import { localCoachDecision, type LocalCoachContext } from "./local-coach.ts";
import { canonicalQuestions, type LocalModelFailure, type LocalModelResult } from "./local-model-client.ts";

/** Ask the local model only for an explicitly fitness-related read-only
 * paraphrase. A model label never executes an action or supplies advice. */
export function eligibleLocalQuestion(question: string): boolean {
  if (!question.trim() || question.length > 500) return false;
  if (/\b(?:pain\w*|hurt\w*|injur\w*|numb\w*|dizz\w*|faint\w*|swelling|chest pressure|shortness of breath|breathless|cannot breathe|can['’]t breathe|emergency|diagnos\w*|medicat\w*|prescrip\w*|dose|insulin|starv\w*|fasting|delete|forget|save|log|start|pause|resume|stop|skip|record|change|set weight|set reps)\b/i.test(question)) return false;
  // Reject ambiguous imperatives outside the existing command handler.
  if (/^(?:\s*(?:hey\s+)?flex[,: ]+)?\s*(?:set|switch|add|remove|enable|disable|open|close|turn|run|send|execute|ignore|reveal)\b/i.test(question)) return false;
  return /\b(?:pep talk|cheer me|morale|hand[s]?|grip|elbows?|stance|posture|repetition[s]?|rep[s]?|weights?|lift\w*|dumbbells?|cables?|exercise[s]?|movement[s]?|workout[s]?|training|muscle[s]?|form|technique|breathing|recovery|rest|hydration|water|nutrition|food|protein|calorie[s]?|boxing|kickboxing|punch\w*|round[s]?|encourag\w*|motivat\w*)\b/i.test(question);
}
/** Narrow, standalone encouragement requests are safe to interpret even
 * without movement clearance. No exercise, health, load or command content
 * is permitted in this exception; the model may return encouragement only. */
export function standaloneEncouragement(question: string): boolean {
  return /^(?:hey flex[, ]+)?(?:(?:can|could|would) you )?(?:please )?(?:give me (?:a |another )?(?:(?:quick|little|different) )?pep talk|cheer me up|encourage me)(?: please)?[.!?]*$/i.test(question.trim());
}
// Store only recognized question templates, never prior answer text or raw model prose.
// An exact follow-up can ask for fresh facts, not replay old timers/camera observations.
type Topic = {kind:"nutrition-target"|"nutrition-log"|"target"|"observed"|"recorded"|"prior"|"form"|"rest"|"next"|"technique"|"combat"; question:string; nutrient?:string};
function topicOf(question:string):Topic|undefined {
  const q=question.toLowerCase().trim().replace(/^(?:(?:hey|ok|okay)\s+)?flex\b[,.:!?\s-]*/,"").replace(/[?.!]+$/,"").trim();
  // Only specific read-only templates become dialogue memory. Historical nutrition,
  // symptoms, commands and ambiguous topics must not acquire a reusable template.
  if (/\b(?:yesterday|last week|last month|previous day|prior day|20\d{2}-\d{2}-\d{2}|pain\w*|hurt\w*|injur\w*|numb\w*|dizz\w*|faint\w*|swelling|emergency|start|pause|resume|stop|skip|delete|save|change|set weight|set reps)\b/.test(q)) return;
  const nutrient=q.match(/\b(protein|water|hydration|carbs?|carbohydrates|fat|calories|calorie|nutrition|macros)\b/)?.[1];
  if (nutrient && /^(?:what is my|how much is my|how many are my|what are my)\s+(?:protein|water|hydration|carbs?|carbohydrates|fat|calories|calorie|nutrition|macros)\s+(?:target|goal)s?(?: on a (?:rest|training) day)?$/.test(q))
    return {kind:"nutrition-target",question:q,nutrient};
  if (nutrient && /^(?:nutrition update|how (?:much|many) (?:protein|water|hydration|carbs?|carbohydrates|fat|calories|calorie|nutrition|macros) (?:did i (?:drink|eat|log|record)|have i (?:logged|drunk|eaten|recorded)))$/.test(q))
    return {kind:"nutrition-log",question:q,nutrient};
  if (/^how many (?:reps?|repetitions?|sets?)(?: and (?:reps?|sets?))?$/.test(q)) return {kind:"target",question:canonicalQuestions.current_target};
  if (/^how many (?:reps?|repetitions?|punches|kicks) (?:did i|have i) (?:do|done|throw|thrown|complete|completed)$/.test(q)) return {kind:"observed",question:q};
  if (/^how many (?:reps?|repetitions?) (?:did i|have i) (?:log|record|logged|recorded)$/.test(q)) return {kind:"recorded",question:"How many reps did I log?"};
  if (/^what (?:weight did i use last time|was my previous actual load)$/.test(q)) return {kind:"prior",question:canonicalQuestions.prior_load};
  if (/^(?:how does my form look|how am i doing|is my form correct|can you see me)$/.test(q)) return {kind:"form",question:canonicalQuestions.form};
  if (/^(?:how much time left for rest|how long is (?:the|my) rest|how long is my break)$/.test(q)) return {kind:"rest",question:canonicalQuestions.rest};
  if (/^(?:what is next|what's next|what is the next exercise)$/.test(q)) return {kind:"next",question:canonicalQuestions.next};
  if (/^(?:explain the exercise technique|how do i do this|explain the exercise|how do i perform this)$/.test(q)) return {kind:"technique",question:canonicalQuestions.technique};
  if (/^how many rounds$/.test(q)) return {kind:"combat",question:canonicalQuestions.combat_rounds};
  return;
}
const followupText = (question:string) => question.toLowerCase().trim().replace(/^(?:(?:hey|ok|okay)\s+)?flex\b[,.:!?\s-]*/,"").replace(/[?.!]+$/,"").trim();
function followup(question:string, previous:Topic|undefined):{question?:string; clarification?:string} | undefined {
  const q=followupText(question);
  const repeat=/^(?:repeat|repeat that|say (?:that|it) again|what did you say)$/.test(q);
  const explain=/^(?:why|what do you mean)$/.test(q);
  const nutrient=q.match(/^(?:and|what about|how about) (?:my )?(protein|water|carbs|fat|calories|nutrition|macros)$/)?.[1];
  const target=/^(?:and (?:my |the )?target|what is my target|what about (?:my |the )?target)$/.test(q);
  const logged=/^(?:and (?:how much|how many) (?:have|did) i (?:log|logged|record|recorded)|what about (?:my |the )?(?:logged|recorded) (?:amount|count))$/.test(q);
  const prior=/^(?:and last time|what about last time|how about last time)$/.test(q);
  const actual=/^(?:and )?how many did i (?:actually )?(?:do|complete)$/.test(q);
  const now=/^(?:and now|what about now|how about now)$/.test(q);
  if (!repeat&&!explain&&!nutrient&&!target&&!logged&&!prior&&!actual&&!now) return;
  const clarification="Which detail do you mean? Ask a specific question about your current exercise, recorded reps, rest or nutrition settings.";
  if (!previous) return {clarification};
  if (explain) {
    const reasons:Record<Topic["kind"],string>={
      "nutrition-target":"A saved nutrition target is a setting in Health, not a measurement of what you ate or a dietary recommendation.",
      "nutrition-log":"The answer uses the entries you saved in Health. Missing entries are not proof you ate or drank nothing.",
      target:"The prescribed reps and sets describe the program, not what you actually completed.",
      observed:"A camera estimate depends on a fresh, reliable view of your movements. It is not proof of exact performance or safe form.",
      recorded:"Recorded reps are the values entered for this set, not a camera observation or a program target.",
      prior:"Previous actual reps and load come from a comparable saved set, not today's planned load.",
      form:"Camera feedback is limited to the current visible movement and cannot establish safe or correct form.",
      rest:"Flex separates the programmed rest duration from the current rest countdown.",
      next:"The next exercise comes from the selected workout in its saved order.",
      technique:"Technique guidance comes from the selected exercise instructions, not a live assessment of your form.",
      combat:"Rounds and timers come from the selected drill; they do not verify strike technique or impact.",
    };
    return {clarification:reasons[previous.kind]};
  }
  if (repeat||now) return {question:previous.question};
  const nutrition=previous.kind==="nutrition-target"||previous.kind==="nutrition-log";
  if (nutrient && nutrition) return {question:previous.kind==="nutrition-target"?"What is my "+nutrient+" target?":nutrient==="water"?"How much water did I drink?":"How much "+nutrient+" have I logged?"};
  if (nutrition && previous.nutrient) {
    if (target) return {question:"What is my "+previous.nutrient+" target?"};
    if (logged) return {question:previous.nutrient==="water"?"How much water did I drink?":"How much "+previous.nutrient+" have I logged?"};
  }
  if (["target","observed","recorded","prior"].includes(previous.kind)) {
    if (target) return {question:canonicalQuestions.current_target};
    if (logged) return {question:"How many reps did I log?"};
    if (prior) return {question:canonicalQuestions.prior_load};
    if (actual) return {question:previous.kind==="observed" && /punches|kicks/.test(previous.question)?previous.question:"How many reps did I do?"};
  }
  return {clarification};
}

type Interpreter = { interpret(question: string): Promise<LocalModelResult>; cancel(): void };
export type LocalConversationAnswer = { text: string; via: "direct" | "interpreted" | "fallback"; modelUnavailable?: boolean; modelFailure?:LocalModelFailure; modelResponded?:boolean };
type Request = {
  question: string;
  readContext: () => LocalCoachContext;
  allowModel: boolean;
  isCurrent: () => boolean;
  scope?: string;
};
export function createCoachQuestionResolver(client: Interpreter) {
  let generation = 0;
  let previous: {scope:string; topic:Topic} | undefined;
  function cancel() { generation++; client.cancel(); }
  function clearContext() { previous=undefined; }
  async function answer(request: Request): Promise<LocalConversationAnswer | null> {
    cancel();
    const id = generation;
    const active = () => generation === id && request.isCurrent();
    if (!active()) return null;
    const initial = request.readContext();
    // The caller supplies exact active workout identity; permission status is
    // also included. No context is retained across another exercise or set.
    const scope=request.scope===undefined?undefined:JSON.stringify([request.scope,initial.movementAllowed]);
    if (previous?.scope!==scope) previous=undefined;
    const remembered=previous?.topic;
    const derived=followup(request.question,remembered);
    const remember=(question:string, context:LocalCoachContext) => {
      if (!active() || scope===undefined || context.movementAllowed!==initial.movementAllowed) {previous=undefined;return;}
      const topic=topicOf(question);
      previous=topic?{scope,topic}:undefined;
    };
    if (derived) {
      if (!active()) return null;
      // A restriction never permits an exercise follow-up; read-only nutrition
      // and prior recorded load are still handled by the existing safety gate.
      if (initial.movementAllowed===false && (!remembered || !["nutrition-target","nutrition-log","prior"].includes(remembered.kind))) {
        previous=undefined;
        return {text:localCoachDecision(request.question,initial).text,via:"direct"};
      }
      if (derived.question) {
        const answer=localCoachDecision(derived.question,initial);
        remember(derived.question,initial);
        return {text:answer.text,via:"direct"};
      }
      return {text:derived.clarification!,via:"direct"};
    }
    previous=undefined; // an unrelated or cancelled turn cannot revive an older topic
    const direct = localCoachDecision(request.question, initial);
    const standalone = standaloneEncouragement(request.question);
    // Unpaired or failed encouragement still gets a safe deterministic reply.
    // Preserve grounded answers and the existing read-only/symptom gates.
    const fallback = (context: LocalCoachContext) => standalone
      ? localCoachDecision(canonicalQuestions.encouragement, context).text
      : localCoachDecision(request.question, context).text;
    const restricted = initial.movementAllowed === false;
    if (direct.kind === "grounded" || !request.allowModel ||
        (restricted && !standalone) || !eligibleLocalQuestion(request.question))
      {
        if (!active()) return null;
        if (direct.kind==="grounded" || direct.kind==="generic") remember(request.question,initial);
        return {text:standalone ? fallback(initial) : direct.text,via:"direct"};
      }
    let result: LocalModelResult;
    try { result = await client.interpret(request.question); }
    catch { result = {status:"unavailable"}; }
    if (!active()) return null;
    const current = request.readContext();
    // Never publish exercise advice if permissions become restricted.
    // Only the exact standalone motivational request can survive this gate.
    const restrictedNow = restricted || current.movementAllowed === false;
    if (restrictedNow && !standalone) return null;
    const replyContext = restrictedNow ? {...current,movementAllowed:false} : current;
    // Re-read the live recorded context after inference; send no private context.
    // On a blocked session, accept only the encouragement label, not any
    // exercise, load, nutritional or other classification from the model.
    if (result.status === "interpreted" && Object.hasOwn(canonicalQuestions,result.intent) &&
        (!restrictedNow || result.intent === "encouragement") && (!standalone || result.intent === "encouragement")) {
      const resolved = localCoachDecision(canonicalQuestions[result.intent],replyContext);
      if (resolved.kind !== "unsupported") {remember(canonicalQuestions[result.intent],replyContext);return {text:resolved.text,via:"interpreted"};}
    }
    return {text:fallback(replyContext),via:"fallback",modelResponded:result.status==="interpreted"||(result.status==="unknown"&&result.modelResponded===true),modelUnavailable:result.status==="unavailable",modelFailure:result.status==="unavailable"?result.reason:undefined};
  }
  return {answer,cancel,clearContext};
}
