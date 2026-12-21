export type CircuitCuePart = "movement" | "breathing" | "ready" | "finish";
export type CircuitCue = { readonly key: string; readonly part: CircuitCuePart };

/** Exact countdowns and spaced reminders, using only existing Marcus recordings.
 * No generated speech and no inference of the athlete's performance. A missed
 * cue is not replayed late after audio or video interruption. */
export function circuitCueAt(phase: string, secondsLeft: number | null, duration: number | undefined): CircuitCue | null {
  if (secondsLeft === null || !Number.isInteger(secondsLeft) || secondsLeft <= 0) return null;
  if (phase === "transition") return secondsLeft === 5 ? {key:"transition-ready",part:"ready"} : null;
  if (phase === "work") {
    if (secondsLeft === 10) return {key:"work-finish",part:"finish"};
    if (duration && duration - secondsLeft === 20 && secondsLeft > 10) return {key:"work-form",part:"movement"};
    return null;
  }
  if ((phase === "warmup" || phase === "cooldown") && duration) {
    const elapsed = duration - secondsLeft;
    if (elapsed >= 30 && elapsed % 30 === 0 && secondsLeft >= 15)
      return {key:phase+":"+elapsed,part:(elapsed/30)%2 === 1 ? "breathing" : "movement"};
    if (secondsLeft === 10) return {key:phase+"-finish",part:"finish"};
  }
  return null;
}
