export type LocalCoachContext = {
  exercise?: string;
  workout?: string;
  phase?: string;
  setNumber?: number;
  totalSets?: number;
  target?: string;
  weight?: string;
  reps?: string;
  next?: string;
  restSeconds?: number;
  remainingSeconds?: number | null;
  cues?: readonly string[];
  dialogue?: readonly string[];
  camera?: { active?: boolean; confidence?: number; reps?: number; cue?: string | null };
};

// Deterministic, device-local coaching. No network or metered inference.
export function localCoachReply(message: string, context: LocalCoachContext): string {
  const q = message.toLowerCase().trim();
  const exercise = context.exercise || "this exercise";
  const prior = [...(context.dialogue ?? [])].reverse().find(line => line.startsWith("Flex: "))?.slice(6);
  if (/chest pain|chest pressure|faint|shortness of breath|breathless|can['’]t breathe|cannot breathe/.test(q))
    return "Stop exercising. If you have chest pain, fainting, or severe breathing trouble, seek emergency medical help now.";
  if (/pain|hurt|numb|dizz|injur|sharp|swelling/.test(q))
    return "Stop the movement if it hurts or you feel dizzy or numb. Do not push through concerning symptoms. Get appropriate medical advice before resuming.";
  if (/repeat|say (that|it) again|what did you say/.test(q))
    return prior || "Ask me about your exercise, target, form cues or next movement.";
  if (/^\s*(flex[,. ]*)?(why|what do you mean)[?.!\s]*$/.test(q) && prior)
    return "My guidance is based on your current workout, not an assumption about your form. " + (context.cues?.[0] || "Use a controlled range and follow the prescribed target.");
  if (/how many.*(rep|set)|target|prescri|what.*(rep|set)|which set/.test(q))
    return exercise + ": " + (context.target || "use the target shown") + (context.totalSets ? ". Set " + (context.setNumber ?? 1) + " of " + context.totalSets : "") + ".";
  if (/next|after this/.test(q)) return context.next ? "Next is " + context.next + "." : "This is the final exercise in the selected workout.";
  if (/rest|break|how long|time left/.test(q))
    return context.phase === "rest" && context.remainingSeconds != null ? "You have " + context.remainingSeconds + " seconds of rest left." : "Your programmed rest is " + (context.restSeconds ?? 0) + " seconds. Recover before the next set.";
  if (/too heavy|too light|weight|load|harder|easier|fatigue|tired/.test(q))
    return (context.weight ? "Your logged target is " + context.weight + " pounds. " : "") + "Choose a manageable load that allows controlled reps. If you cannot maintain the prescribed form, reduce the load or stop. Change the target using the workout controls.";
  if (/how.*(look|doing|form)|did i.*(right|well)|count.*rep/.test(q)){
    if (context.camera?.active && (context.camera.confidence ?? 0) >= 0.65 && context.camera.cue)
      return "The tracking system reports: " + context.camera.cue + " It cannot verify every aspect of your form.";
    return "I cannot reliably see your form right now. " + (context.cues?.join(" ") || "Keep the movement controlled.");
  }
  if (/motivat|encourag|give up|keep going/.test(q))
    return [
      "You showed up for yourself today. Take it one controlled repetition at a time.",
      "No rush. The goal is steady progress, not proving anything in one set.",
      "You've got time. Adjust the load or rest if that's what you need.",
      "Every safe, intentional effort counts. Keep listening to your body.",
    ].find(line => line !== prior && !(context.dialogue ?? []).slice(-6).includes("Flex: " + line)) || "Take a breath and reset. It's okay to take a break.";
  if (/protein|nutrition|eat|meal|drink|hydration/.test(q))
    return "Fuel consistently and drink water. For individualized nutrition targets, use your nutrition plan. I cannot calculate a personalized intake from this workout alone.";
  if (/how|technique|form|breath|explain|show|exercise|movement|why/.test(q))
    return exercise + ". " + (context.cues?.join(" ") || "Follow the displayed exercise instructions and move with control.");
  return "I can answer workout questions locally about technique, sets, reps, rest, load and the next exercise. I cannot answer that question reliably in local mode.";
}
