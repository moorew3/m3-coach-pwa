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
type Interpreter = { interpret(question: string): Promise<LocalModelResult>; cancel(): void };
export type LocalConversationAnswer = { text: string; via: "direct" | "interpreted" | "fallback"; modelUnavailable?: boolean; modelFailure?:LocalModelFailure };
type Request = {
  question: string;
  readContext: () => LocalCoachContext;
  allowModel: boolean;
  isCurrent: () => boolean;
};
export function createCoachQuestionResolver(client: Interpreter) {
  let generation = 0;
  function cancel() { generation++; client.cancel(); }
  async function answer(request: Request): Promise<LocalConversationAnswer | null> {
    cancel();
    const id = generation;
    const active = () => generation === id && request.isCurrent();
    if (!active()) return null;
    const initial = request.readContext();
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
      return active() ? {text:standalone ? fallback(initial) : direct.text,via:"direct"} : null;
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
        (!restrictedNow || result.intent === "encouragement")) {
      const resolved = localCoachDecision(canonicalQuestions[result.intent],replyContext);
      if (resolved.kind !== "unsupported") return {text:resolved.text,via:"interpreted"};
    }
    return {text:fallback(replyContext),via:"fallback",modelUnavailable:result.status==="unavailable",modelFailure:result.status==="unavailable"?result.reason:undefined};
  }
  return {answer,cancel};
}
