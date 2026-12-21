export type MirrorDisplay = "phone" | "mirror" | "glasses";
export function mirrorLight(phase: string, running: boolean, safetyHold: boolean): string {
  if (safetyHold) return "#e6b16a";
  if (phase === "complete") return "#78d9a9";
  if (!running) return "#566578";
  if (phase === "rest" || phase === "transition") return "#80b5dd";
  if (phase === "cooldown" || phase === "warmup") return "#9cb4e3";
  return "#e6b16a";
}
export function musicGain(volume: number, speaking: boolean): number {
  return Math.min(1, Math.max(0, Number.isFinite(volume) ? volume : 0)) * (speaking ? 0.28 : 1);
}
const work = [
  "One controlled rep at a time. You've got this.",
  "Find your rhythm. Quality matters more than speed.",
  "Stay steady. Make each comfortable repetition count.",
  "You're investing in yourself. Take the time you need.",
  "Keep the movement intentional. Adjust if you need to.",
  "Show up for yourself, not for a number.",
];
const rest = [
  "Take your time. Let your breathing settle.",
  "That effort matters. Give yourself room to recover.",
  "Reset your grip and shoulders. No need to rush.",
];
export function mirrorMotivation(phase: string, running: boolean, elapsed: number, safetyHold: boolean): string {
  if (safetyHold) return "";
  if (phase === "complete") return "You made time for yourself today. Review your session and recover.";
  if (phase === "ready") return "Let's make today count. Start when you're ready.";
  if (!running) return "";
  if (phase === "rest" || phase === "transition") return rest[Math.floor(elapsed / 20) % rest.length];
  if (phase === "warmup") return "Ease into it. Give yourself time to prepare.";
  if (phase === "cooldown") return "Bring it down gently. You don't need to rush.";
  return work[Math.floor(elapsed / 25) % work.length];
}
