import type { V2Exercise, V2Workout } from "./types";

// Draft program: no new equipment, no paid audio/video calls, no media substitutions.
// Keep the existing workout catalog and identity approval gates unchanged.
function lift(id: string, name: string, motionKey: string, equipment: string[], reps: [number, number], cues: string[]): V2Exercise {
  return { id, name, motionKey, equipment, category: "strength", sets: 3,
    reps: reps.join("–"), repRange: reps, restSeconds: 90, cues,
    warmupStyle: "compound", loadClass: "upper" };
}
function timed(id: string, name: string, motionKey: string, equipment: string[], cues: string[]): V2Exercise {
  return { id, name, motionKey, equipment, category: "cardio", sets: 3,
    seconds: 40, restSeconds: 20, cues, warmupStyle: "none", loadClass: "upper" };
}

export const LOW_IMPACT_STRENGTH: V2Workout[] = [
  { id: "low-impact-push", title: "Monday · Machine chest, shoulders & triceps",
    focus: "Controlled strength · five exercises · no jumping",
    exercises: [
      lift("li-chest", "Machine chest press", "chestPress", ["chest press machine"], [8,12], ["Set the seat so handles align with mid-chest.", "Press smoothly; return under control.", "Exhale as you press."]),
      lift("li-incline", "Incline dumbbell press", "inclinePress", ["adjustable bench","dumbbells"], [8,12], ["Use supported bench setup.", "Lower slowly; do not bounce.", "Keep breathing."]),
      lift("li-lateral", "Dumbbell lateral raise", "lateralRaise", ["dumbbells"], [12,15], ["Use a light load and stable support.", "Raise without swinging.", "Control the lowering."]),
      lift("li-triceps", "Cable rope pressdown", "tricepsPressdown", ["cable machine","rope"], [10,15], ["Use a stable, permitted position.", "Keep elbows close to your sides.", "Exhale on the press."]),
      lift("li-band", "Band pull-apart", "bandPullApart", ["resistance band"], [12,15], ["Start with light resistance.", "Separate hands without arching your back.", "Return slowly."]),
    ] },
  { id: "low-impact-pull", title: "Wednesday · Machine back, arms & shoulders",
    focus: "Controlled strength · five exercises · no jumping",
    exercises: [
      lift("li-lat", "Cable lat pulldown", "latPulldown", ["cable machine","lat bar"], [8,12], ["Use secure support.", "Pull elbows down, without jerking.", "Return slowly."]),
      lift("li-row", "Seated cable row", "seatedRow", ["cable machine","row attachment"], [8,12], ["Keep torso supported and use only permitted leg positioning.", "Draw elbows back.", "Release with control."]),
      lift("li-hammer", "Dumbbell hammer curl", "hammerCurl", ["dumbbells"], [10,15], ["Keep palms facing in.", "Curl without rocking.", "Lower slowly."]),
      lift("li-rear", "Band pull-apart", "bandPullApart", ["resistance band"], [12,15], ["Use a comfortable shoulder range.", "Keep shoulders relaxed.", "Control the return."]),
      lift("li-raise", "Dumbbell lateral raise", "lateralRaise", ["dumbbells"], [12,15], ["Use a light controlled load.", "Lift without swinging.", "Breathe steadily."]),
    ] },
];

export const LOW_IMPACT_CARDIO: V2Workout = {
  id: "low-impact-follow-along",
  title: "Friday · No-jump weighted cardio",
  focus: "Five movements · three rounds · 40s work / 20s transitions · follow-along draft",
  circuit: {
    transitionSeconds: 20,
    warmup: { id: "li-warmup", name: "Gentle shoulder mobility", motionKey: "shoulderMobility",
      category: "mobility", sets: 1, seconds: 180, restSeconds: 0,
      cues: ["Choose a comfortable supported position.", "Move slowly within a comfortable range.", "Breathe normally."] },
    cooldown: { id: "li-cooldown", name: "Gentle chest mobility", motionKey: "chestMobility",
      category: "mobility", sets: 1, seconds: 120, restSeconds: 0,
      cues: ["Use a stable position.", "Ease into comfortable movement.", "Let breathing settle."] },
  },
  exercises: [
    timed("li-cardio-hammer","Hammer curls","hammerCurl",["light dumbbells"],["Stable supported position.","Curl at a controlled pace.","Keep breathing."]),
    timed("li-cardio-lateral","Lateral raises","lateralRaise",["light dumbbells"],["Choose a light weight.","No swinging or shrugging.","Slow lowering."]),
    timed("li-cardio-band","Band pull-aparts","bandPullApart",["light resistance band"],["Use a comfortable range.","Separate hands smoothly.","Return under control."]),
    timed("li-cardio-row","Seated cable row","seatedRow",["cable machine"],["Only use a permitted supported setup.","Draw elbows back without rocking.","Control the release."]),
    timed("li-cardio-box","Unweighted boxing guard and punches","jabCross",[],["Use a medically permitted stable position.","Punch without weights or forced pivoting.","Keep the pace comfortable."]),
  ],
};

// Planned circuit timeline: rounds rotate through movements; transitions are
// preparation/recovery, not work. 3 x 5 x 40 + 14 x 20 = 880 seconds (14:40).
// Warm-up and cool-down use separate phases and require verified motion/audio.
export const LOW_IMPACT_CARDIO_DRAFT = {
  workout: LOW_IMPACT_CARDIO,
  rounds: 3,
  transitionSeconds: 20,
  warmupSeconds: 180,
  cooldownSeconds: 120,
  requiresVerifiedMotionAndAudio: true,
  releaseReady: false,
} as const;

// QA circuits, including the independent athlete candidate, must never become
// selectable on the public production URL simply by adding a query parameter.
export function isPrivateCardioPreview(location: { hostname: string; search: string }): boolean {
  const local = ["localhost", "127.0.0.1", "[::1]", "::1"].includes(location.hostname);
  return local && new URLSearchParams(location.search).get("cardio-preview") === "1";
}

export function lowImpactCardioTimeline() {
  const { workout, rounds, transitionSeconds } = LOW_IMPACT_CARDIO_DRAFT;
  const intervals: { exerciseId: string; round: number; phase: "work" | "transition"; seconds: number }[] = [];
  for (let round = 1; round <= rounds; round++) {
    workout.exercises.forEach((exercise, index) => {
      intervals.push({ exerciseId: exercise.id, round, phase: "work", seconds: exercise.seconds! });
      const last = round === rounds && index === workout.exercises.length - 1;
      if (!last) {
        const next = workout.exercises[(index+1) % workout.exercises.length];
        intervals.push({ exerciseId: next.id, round: index === workout.exercises.length-1 ? round+1 : round, phase: "transition", seconds: transitionSeconds });
      }
    });
  }
  return intervals;
}
