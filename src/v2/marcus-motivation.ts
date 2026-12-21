/** Recorded with approved Marcus - Warm & Friendly voice 0fadce1e82af494a93873aa38ea8d106.
 * Original take duration: 37.824s, 24kHz mono MP3. Boundaries verified against
 * provider word timings and measured inter-phrase silence. No runtime synthesis. */
export const MOTIVATION_URL = "/media/marcus-trainer/motivation-20261221.mp3";
export const MOTIVATION_TAKE_DURATION = 37.824;
export const MARCUS_MOTIVATION = [
  {
    "id": 1,
    "phase": "warmup",
    "text": "Good to see you, Will. I'm glad you made time for yourself today.",
    "segment": [
      0,
      3.18
    ]
  },
  {
    "id": 2,
    "phase": "warmup",
    "text": "Let's ease into it. Give yourself time to get comfortable.",
    "segment": [
      3.18,
      6.1
    ]
  },
  {
    "id": 3,
    "phase": "work",
    "text": "One controlled rep at a time. You've got this.",
    "segment": [
      6.1,
      8.83
    ]
  },
  {
    "id": 4,
    "phase": "work",
    "text": "Find your rhythm. Quality matters more than speed.",
    "segment": [
      8.83,
      12.1
    ]
  },
  {
    "id": 5,
    "phase": "work",
    "text": "You're putting in the work. Take it at your own pace.",
    "segment": [
      12.1,
      14.87
    ]
  },
  {
    "id": 6,
    "phase": "work",
    "text": "Stay steady. Make each comfortable repetition count.",
    "segment": [
      14.87,
      18.18
    ]
  },
  {
    "id": 7,
    "phase": "rest",
    "text": "Take your time. Let your breathing settle.",
    "segment": [
      18.18,
      20.9
    ]
  },
  {
    "id": 8,
    "phase": "rest",
    "text": "Reset your grip and shoulders. There's no need to rush.",
    "segment": [
      20.9,
      24.15
    ]
  },
  {
    "id": 9,
    "phase": "rest",
    "text": "It's okay to adjust the load. Listen to your body.",
    "segment": [
      24.15,
      26.96
    ]
  },
  {
    "id": 10,
    "phase": "rest",
    "text": "Give yourself the recovery time you need. We'll start when you're ready.",
    "segment": [
      26.96,
      30.68
    ]
  },
  {
    "id": 11,
    "phase": "cooldown",
    "text": "Let's bring it down gently. Take a moment to catch your breath.",
    "segment": [
      30.68,
      34.2
    ]
  },
  {
    "id": 12,
    "phase": "complete",
    "text": "I'm proud of the time you made for yourself today. Recover well.",
    "segment": [
      34.2,
      37.75
    ]
  }
] as const;
export type MotivationClip = typeof MARCUS_MOTIVATION[number];
export type MotivationContext = { phase: string; circuit: boolean; running: boolean; voiceOn: boolean; safetyHold: boolean; busy: boolean; elapsed: number; remaining: number | null; ordinal: number; lastSpoken: number; totalElapsed: number; };
/** Only a short, phase-relevant, non-performance-claiming prompt. Avoid
 * countdowns, stale instructions and relentless chatter. The personalized
 * greeting is for Will's personal app, not a future multi-user release. */
export function motivationAt(c: MotivationContext): MotivationClip | null {
  if (!c.running || !c.voiceOn || c.safetyHold || c.busy || c.elapsed < 10 || c.totalElapsed - c.lastSpoken < 32 || (c.remaining !== null && c.remaining < 15)) return null;
  if (!["warmup", "work", "rest", "cooldown"].includes(c.phase)) return null;
  // Stay clear of established form/reminder checkpoints (20, 25, 30s).
  const offset = c.elapsed % 30;
  if (offset < 10 || offset > (c.circuit ? 15 : 19)) return null;
  const choices = MARCUS_MOTIVATION.filter(clip => clip.phase === c.phase);
  return choices[Math.max(0, c.ordinal) % choices.length] ?? null;
}
export const completedMotivation = MARCUS_MOTIVATION[11];

