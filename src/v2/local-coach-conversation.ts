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
    if (direct.kind === "grounded" || !request.allowModel || initial.movementAllowed === false || !eligibleLocalQuestion(request.question))
      return active() ? {text:direct.text,via:"direct"} : null;
    let result: LocalModelResult;
    try { result = await client.interpret(request.question); }
    catch { result = {status:"unavailable"}; }
    if (!active()) return null;
    const current = request.readContext();
    if (current.movementAllowed === false) return null;
    // Re-read the live recorded context after inference, never send it to the model.
    if (result.status === "interpreted" && Object.hasOwn(canonicalQuestions,result.intent)) {
      const resolved = localCoachDecision(canonicalQuestions[result.intent],current);
      if (resolved.kind !== "unsupported") return {text:resolved.text,via:"interpreted"};
    }
    return {text:localCoachDecision(request.question,current).text,via:"fallback",modelUnavailable:result.status==="unavailable",modelFailure:result.status==="unavailable"?result.reason:undefined};
  }
  return {answer,cancel};
}
