export type LocalCoachContext = {
  exercise?: string;
  category?: "strength" | "boxing" | "kickboxing" | "cardio" | "core" | "mobility";
  prescribedSeconds?: number;
  movementAllowed?: boolean;
  nutrition?: LocalNutritionContext;
  previousSet?: { day: string; set: number; reps: number | null; actualLbs: number | null };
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
  camera?: { active?: boolean; confidence?: number; reps?: number; kind?: "reps" | "punches" | "kicks"; cue?: string | null };
};

/** Read only the existing nutrition log. Never hydrate sync or write storage here.
 * Match the store's UTC todayKey() and existing arm-growth-tracker:v1 persistence.
 * Invalid totals are not replaced with fabricated zeros.
 */
export type LocalNutritionContext = {
  food: { calories: number; protein: number; carbs: number; fat: number } | null;
  water: number | null;
  foodIncomplete?: true;
  targets?: Partial<Record<"trainingCal" | "restCal" | "protein" | "carbs" | "fat" | "water", number>>;
  trainingDay?: boolean;
};

const record = (value: unknown): Record<string, unknown> | undefined =>
  value && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : undefined;
const nonnegative = (value: unknown): value is number =>
  typeof value === "number" && Number.isFinite(value) && value >= 0;

export function readLocalNutrition(
  storage: Pick<Storage, "getItem">,
  date = new Date().toISOString().slice(0, 10),
): LocalNutritionContext | undefined {
  try {
    const raw = storage.getItem("arm-growth-tracker:v1");
    const state = raw ? record(JSON.parse(raw)) : undefined;
    const nutrition = record(state?.nutrition);
    const day = record(nutrition?.[date]);
    const storedTargets = record(state?.targets);
    const targets: NonNullable<LocalNutritionContext["targets"]> = {};
    for (const key of ["trainingCal", "restCal", "protein", "carbs", "fat", "water"] as const) {
      const value = storedTargets?.[key];
      if (nonnegative(value) && value > 0) targets[key] = value;
    }
    const targetContext = {
      ...(Object.keys(targets).length ? {targets} : {}),
      ...(typeof day?.trainingDay === "boolean" ? {trainingDay:day.trainingDay} : {}),
    };
    if (!day) return { food: null, water: null, ...targetContext };
    let food: LocalNutritionContext["food"] = null;
    let foodIncomplete=false;
    if (Array.isArray(day.entries) && day.entries.length) {
      const total = { calories: 0, protein: 0, carbs: 0, fat: 0 };
      let valid = true;
      for (const entry of day.entries) {
        const e = record(entry);
        if (e?.unknownMacros===true) {foodIncomplete=true;valid=false;break;}
        if (!e || !nonnegative(e.cal) || !nonnegative(e.protein) || !nonnegative(e.carbs) || !nonnegative(e.fat)) {
          valid = false;
          break;
        }
        total.calories += e.cal;
        total.protein += e.protein;
        total.carbs += e.carbs;
        total.fat += e.fat;
      }
      if (valid && Object.values(total).every(nonnegative)) food = total;
    }
    return { food, water: nonnegative(day.water) && day.water > 0 ? day.water : null, ...(foodIncomplete ? {foodIncomplete:true as const} : {}), ...targetContext };
  } catch { return undefined; }
}

const nutritionIntent = /\b(?:protein|nutrition|nutritional|meal(?:s)?|eat|eating|drink|hydration|water|calories|calorie|carbs?|carbohydrates|fat|macros?|food|fuel)\b/;
function nutritionReply(q: string, nutrition: LocalNutritionContext | undefined): string {
  if (/\b(?:yesterday|last week|prior day|previous day|last month|earlier this week)\b|\b20\d{2}-\d{2}-\d{2}\b/.test(q)) return "I only have your current nutrition log here. Open Health and select the saved date to review past food and water entries.";
  if (!nutrition) return "I cannot read today's saved nutrition log. Review your entries in Health; I won't guess what you've eaten or drunk.";
  const { food, water, targets, trainingDay } = nutrition;
  // A target is a configured goal, not an amount actually eaten or a new
  // prescription. Never infer the day type or invent a missing target.
  const asksTarget = /\b(?:targets?|goals?|aim for|should (?:i|we) (?:eat|drink|have|consume))\b/.test(q);
  if (asksTarget) {
    const requested = {
      protein: /\bprotein\b/.test(q), carbs: /\b(?:carbs?|carbohydrates)\b/.test(q),
      fat: /\bfat\b/.test(q), water: /\b(?:water|hydration|drink)\b/.test(q),
      calories: /\b(?:calories|calorie|eat|consume)\b/.test(q),
    };
    const all = /\b(?:macros?|nutrition|nutritional)\b/.test(q) || !Object.values(requested).some(Boolean);
    const lines: string[] = [];
    const add = (label: string, value: number | undefined, unit: string) => {
      if (nonnegative(value) && value > 0) lines.push(`Saved ${label} target: ${value}${unit}.`);
      else lines.push(`No readable saved ${label} target is available.`);
    };
    if (all || requested.protein) add("protein", targets?.protein, " g");
    if (all || requested.carbs) add("carbohydrate", targets?.carbs, " g");
    if (all || requested.fat) add("fat", targets?.fat, " g");
    if (all || requested.water) add("water", targets?.water, " cups");
    if (all || requested.calories) {
      const explicitTraining = /\btraining day\b/.test(q);
      const explicitRest = /\brest day\b/.test(q);
      const kind = explicitTraining && !explicitRest ? true : explicitRest && !explicitTraining ? false : trainingDay;
      if (explicitTraining && explicitRest || kind === undefined) {
        add("training-day calorie", targets?.trainingCal, " calories");
        add("rest-day calorie", targets?.restCal, " calories");
      } else add(kind ? "training-day calorie" : "rest-day calorie", kind ? targets?.trainingCal : targets?.restCal, " calories");
    }
    return lines.join(" ") + " These are saved settings, not logged intake or a dietary recommendation. Review them in Health; I have not changed them.";
  }
  const wantsWater = /\b(?:drink|hydration|water)\b/.test(q);
  const wantsFood = /\b(?:protein|nutrition|nutritional|meal(?:s)?|eat|eating|calories|calorie|carbs?|carbohydrates|fat|macros?|food|fuel)\b/.test(q);
  const parts: string[] = [];
  if (wantsFood || !wantsWater) {
    parts.push(food
      ? `Today's saved food entries so far total ${Math.round(food.calories)} calories, ${Math.round(food.protein)} g protein, ${Math.round(food.carbs)} g carbs and ${Math.round(food.fat)} g fat.`
      : nutrition.foodIncomplete ? "Some saved food values are missing for today. Review the food log in Health; I will not treat unknown values as zero." : "No readable food entries are saved for today; that does not mean you haven't eaten.");
  }
  if (wantsWater || /\bnutrition\b/.test(q)) {
    parts.push(water !== null ? `You've logged ${water} cups of water today.` : "No water amount is logged for today.");
  }
  parts.push("These are recorded amounts, not a complete intake assessment. Review your nutrition goals and food log in Health; I won't prescribe intake from a workout alone.");
  return parts.join(" ");
}

function restReply(context: LocalCoachContext): string {
  if (context.phase === "rest" && nonnegative(context.remainingSeconds))
    return `You have ${context.remainingSeconds} seconds of rest left.`;
  if (nonnegative(context.restSeconds))
    return `Your programmed rest is ${context.restSeconds} seconds. Recover before the next set.`;
  return "I cannot read the programmed rest duration. Follow the displayed workout controls.";
}

// Deterministic, device-local coaching. No network or metered inference.
export type LocalCoachRoute = "grounded" | "generic" | "unsupported";
export function localCoachDecision(message: string, context: LocalCoachContext): {kind: LocalCoachRoute; text: string} {
  let kind: LocalCoachRoute = "grounded";
  const text = localCoachReply(message, context, (fallback) => { kind = fallback; });
  return {kind, text};
}
export function localCoachReply(message: string, context: LocalCoachContext, onFallback?: (kind: Exclude<LocalCoachRoute, "grounded">) => void): string {
  const q = message.toLowerCase().trim();
  const exercise = context.exercise || "this exercise";
  const prior = [...(context.dialogue ?? [])].reverse().find(line => line.startsWith("Flex: "))?.slice(6);
  if (/chest pain|chest pressure|faint|shortness of breath|breathless|can['’]t breathe|cannot breathe/.test(q))
    return "Stop exercising. If you have chest pain, fainting, or severe breathing trouble, seek emergency medical help now.";
  if (/pain|hurt|numb|dizz|injur|sharp|swelling/.test(q))
    return "Stop the movement if it hurts or you feel dizzy or numb. Do not push through concerning symptoms. Get appropriate medical advice before resuming.";
  // Route explicit nutrition and previous-performance questions before
  // generic target/weight/rest terms so they use the right domain.
  if (nutritionIntent.test(q)) return nutritionReply(q, context.nutrition);
  // A previous actual load must never be answered using today's target.
  const asksPriorLoad = /\b(?:last time|previous (?:session|workout|attempt)|last workout)\b/.test(q) ||
    /\b(?:previous|prior|past)\s+(?:actual\s+)?(?:load|weight|reps?|performance)\b/.test(q) ||
    /\b(?:did i|have i)\s+(?:lift\w*|use\w*|record\w*|log\w*)\b.*\b(?:before|previously|last session)\b/.test(q);
  if (asksPriorLoad) {
    const previous = context.previousSet;
    if (!previous || !nonnegative(previous.reps) || !nonnegative(previous.actualLbs))
      return "No comparable previous recorded reps and actual load are available for this set. A programmed target is not proof of performance.";
    return `On ${previous.day}, set ${previous.set} of ${exercise} recorded ${previous.reps} reps at ${previous.actualLbs} lb actual load. Review your movement permissions and comfort; I have not changed today's target.`;
  }
  // Read-only records remain available, but a restricted session cannot
  // issue movement, load, camera or old dialogue cues. A standalone pep
  // talk is the resolver's sole restricted-model exception.
  if (context.movementAllowed === false) {
    if (/^(?:please )?encourage me[.!?]*$/.test(q))
      return [
        "Taking time to recover is progress, too. Respect your movement limits; there is no need to train today.",
        "Rest is part of the plan. You can take care of yourself without doing a workout.",
        "Showing up for yourself matters, even on a rest day. Recovery deserves your patience.",
      ].find(line => line !== prior && !(context.dialogue ?? []).slice(-6).includes("Flex: " + line)) || "It is okay to rest. Keep respecting your movement limits.";
    onFallback?.("unsupported");
    return "Your movement permissions do not allow this workout to start. If an approved demonstration is available, use watch-only review. Do not perform restricted movements.";
  }
  if (/repeat|say (that|it) again|what did you say/.test(q))
    return prior || "Ask me about your exercise, target, form cues or next movement.";
  if (/^\s*(flex[,. ]*)?(why|what do you mean)[?.!\s]*$/.test(q) && prior)
    return "My guidance is based on your current workout, not an assumption about your form. " + (context.cues?.[0] || "Use a controlled range and follow the prescribed target.");
  // Explicit requests about actual/observed counts or personal form must be
  // resolved before prescriptions, round summaries or generic technique.
  const asksCount = /\b(?:count (?:my |the )?(?:rep(?:etition)?s?|punches|kicks)|how many (?:rep(?:etition)?s?|punches|kicks) (?:did i|have i|do you see|have you (?:seen|counted))|(?:my|actual|observed|camera) (?:rep|punch|kick) count)\b/.test(q);
  const asksLogged = /\b(?:how many (?:rep(?:etition)?s?) (?:did i|have i) (?:log|record|logged|recorded)|(?:logged|recorded) (?:rep|repetition) count)\b/.test(q);
  if (asksLogged) return context.reps && /^\d+$/.test(context.reps)
    ? `This set has ${context.reps} recorded reps. That is the saved entry, not a camera estimate.`
    : "No recorded rep count is available for this set.";
  const asksForm = /\b(?:how (?:does|did|is|was) my (?:form|stance|guard|jab|cross|punch(?:es)?|kick(?:s)?)\b|how (?:am i|did i) (?:doing|do)\b|how do i look\b|did i (?:do|perform) (?:it|that|this) (?:right|well)|(?:is|was) my (?:form|stance|guard) (?:correct|good|okay|right)|(?:check|watch|assess|review) my (?:form|stance|guard)|can you see me)/.test(q);
  if (asksCount || asksForm) {
    const observation = context.camera;
    const reliable = observation?.active && Number.isFinite(observation.confidence) &&
      (observation.confidence ?? 0) >= 0.65 && (observation.confidence ?? 0) <= 1;
    const askedKind = /\bpunch(?:es)?\b/.test(q) ? "punches" : /\bkick(?:s)?\b/.test(q) ? "kicks" : undefined;
    const count = reliable && observation && (!askedKind || observation.kind === askedKind) && nonnegative(observation.reps) && Number.isSafeInteger(observation.reps)
      ? `Camera estimate: ${observation.reps} observed ${observation.kind ?? "reps"} since tracking began or resumed.` : null;
    if (asksCount) return count
      ? count + " This may be partial; confirm your actual count before recording it."
      : "I cannot reliably count your movements right now. A programmed target is not an observed count. Use your actual count.";
    if (reliable && observation?.cue) return "The tracking system reports: " + observation.cue + " It cannot verify every aspect of your form.";
    if (reliable) return "The camera has a current view but no reliable correction to report. That does not verify correct form or safety.";
    return "I cannot reliably see your form right now. " + (context.cues?.join(" ") || "Follow the displayed movement instructions.");
  }
  const combat = context.category === "boxing" || context.category === "kickboxing";
  const combatQuestion = /\b(?:mma|martial arts|boxing|kickboxing|shadowboxing|shadow boxing|heavy bag|jab|cross|uppercut|hook|rounds?)\b/.test(q);
  if (combatQuestion) {
    if (!combat) return "The current exercise is not a boxing or kickboxing drill. Choose a matching session for review in Train, and confirm movement permissions before starting.";
    const summary = `${exercise}${context.totalSets ? `, round ${context.setNumber ?? 1} of ${context.totalSets}` : ""}${nonnegative(context.prescribedSeconds) && context.prescribedSeconds > 0 ? `, ${context.prescribedSeconds} seconds per work interval` : ""}.`;
    const timer = context.phase === "work" && nonnegative(context.remainingSeconds)
      ? ` ${context.remainingSeconds} seconds remain in this active interval.`
      : context.phase === "rest" && nonnegative(context.remainingSeconds)
        ? ` ${context.remainingSeconds} seconds remain in rest.` : "";
    return summary + timer + " " + (context.cues?.join(" ") || "Review the displayed drill and move with control.") + " Follow your permitted movements; I cannot verify your form or impact from the drill alone.";
  }
  if (/how many.*(rep|set)|target|prescri|what.*(rep|set)|which set/.test(q))
    return exercise + ": " + (context.target || "use the target shown") + (context.totalSets ? ". Set " + (context.setNumber ?? 1) + " of " + context.totalSets : "") + ".";
  // Time until a different exercise cannot be inferred from a single phase timer.
  if (/\b(?:how long|how much time|time remaining|time left)\b.*\b(?:until|before)\b.*\bnext (?:exercise|movement)\b/.test(q))
    return "I cannot determine the total time until the next exercise from the current phase timer alone. Follow the displayed session and rest timers.";
  // An explicit rest-duration question takes precedence over current work time
  // and phrases such as 'after this' that otherwise select the next exercise.
  if (/\b(?:rest|break)\b/.test(q) && /\b(?:how long|how much|time|seconds|duration|programmed|remaining)\b/.test(q))
    return restReply(context);
  if (/next|after this/.test(q)) return context.next ? "Next is " + context.next + "." : "This is the final exercise in the selected workout.";
  if (/\b(?:time left|time remaining|how much time|how long|seconds left)\b/.test(q) &&
      context.phase === "work" && nonnegative(context.remainingSeconds))
    return `${context.remainingSeconds} seconds remain in the current work interval.`;
  if (/rest|break|how long|time left/.test(q))
    return restReply(context);
  if (/too heavy|too light|weight|load|harder|easier|fatigue|tired/.test(q) || /\bhow much (?:am i|should i|will i) (?:lift|lifting)\b/.test(q))
    return (context.weight ? "Your logged target is " + context.weight + " pounds. " : "") + "Choose a manageable load that allows controlled reps. If you cannot maintain the prescribed form, reduce the load or stop. Change the target using the workout controls.";
  if (/motivat|encourag|give up|keep going/.test(q))
    return [
      "You showed up for yourself today. Take it one controlled repetition at a time.",
      "No rush. The goal is steady progress, not proving anything in one set.",
      "You've got time. Adjust the load or rest if that's what you need.",
      "Every safe, intentional effort counts. Keep listening to your body.",
    ].find(line => line !== prior && !(context.dialogue ?? []).slice(-6).includes("Flex: " + line)) || "Take a breath and reset. It's okay to take a break.";
  if (/how|technique|form|breath|explain|show|exercise|movement|why/.test(q)) {
    onFallback?.("generic");
    return exercise + ". " + (context.cues?.join(" ") || "Follow the displayed exercise instructions and move with control.");
  }
  onFallback?.("unsupported");
  return "I can answer locally about technique, sets, reps, rest, recorded load, the selected combat drill and today's nutrition log. I cannot answer that question reliably in local mode.";
}
