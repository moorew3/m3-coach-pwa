import type { V2Exercise, V2Mode, V2Session, V2Workout } from "./types";

export type V2Action =
  | { type: "restore"; session: V2Session }
  | { type: "set-mode"; mode: V2Mode }
  | { type: "select-exercise"; exerciseIndex: number }
  | { type: "set-target-weight"; exerciseId: string; weight: number }
  | { type: "set-reps"; exerciseId: string; setIndex: number; reps: number | null }
  | { type: "set-form"; exerciseId: string; setIndex: number; cleanForm: boolean | null }
  | { type: "start" }
  | { type: "set-training-profile"; profile: "general" | "recovery" }
  | { type: "confirm-plan"; workoutId: string }
  | { type: "confirm-movement"; workoutId: string; exerciseIndex: number }
  | { type: "skip-exercise" }
  | { type: "configure-supersets"; pairs: { a: string; b: string }[] }
  | { type: "pause" }
  | { type: "tick" }
  | { type: "complete-set" }
  | { type: "camera-complete"; workoutId: string; exerciseIndex: number; setIndex: number; reps: number }
  | { type: "next" }
  | { type: "reset"; workout: V2Workout };

export function createV2Session(workout: V2Workout): V2Session {
  return {
    workout,
    mode: workout.id === "shadow-boxing" ? "shadow" : "coach",
    phase: "ready",
    exerciseIndex: 0,
    setIndex: 0,
    elapsedSeconds: 0,
    phaseSecondsLeft: null,
    running: false,
    completedSetIds: [],
    clearedExerciseIds: [],
    trainingProfile: "general",
    planConfirmed: false,
    supersetPairs: [],
    targetWeights: {},
    setResults: {},
  };
}

const setKey = (session: V2Session) =>
  `${session.workout.exercises[session.exerciseIndex]?.id ?? "done"}:${session.setIndex}`;

/** Initial pilot: explicit bilateral curl prescriptions only. A range uses its
 * minimum, visibly disclosed before opt-in; timed/per-side work stays manual. */
export function cameraAutoTarget(exercise?: V2Exercise): number | null {
  if (!exercise || exercise.category !== "strength" || exercise.seconds ||
      !["dumbbellCurl", "hammerCurl"].includes(exercise.motionKey) ||
      /alternat|single|one.arm|unilateral|assisted|each.side|per.side/i.test(exercise.name)) return null;
  const match = exercise.reps?.trim().match(/^(\d+)(?:\s*[-–]\s*(\d+))?(?:\s+reps?)?$/i);
  if (!match) return null;
  const low = Number(match[1]);
  const high = Number(match[2] ?? match[1]);
  return low >= 1 && high >= low && high <= 50 ? low : null;
}

export function movementConfirmed(session: V2Session): boolean {
  const exercise = session.workout.exercises[session.exerciseIndex];
  return Boolean(exercise && ((session.trainingProfile === "general" && session.planConfirmed) || session.clearedExerciseIds?.includes(exercise.id)));
}

function beginWork(session: V2Session): V2Session {
  if (!movementConfirmed(session)) return { ...session, phase: "ready", running: false, phaseSecondsLeft: null };
  const exercise = session.workout.exercises[session.exerciseIndex];
  return {
    ...session,
    phase: "work",
    running: true,
    phaseSecondsLeft: exercise?.seconds ?? null,
  };
}

/** Reuse only unambiguous existing adjacent, equal-set strength pairs.
 * Unsupported/nonadjacent pairings keep the original straight-set order. */
export function validSupersetPairs(workout: V2Workout, pairs: unknown): { a: string; b: string }[] {
  if (!Array.isArray(pairs)) return [];
  const used = new Set<string>();
  const result: { a: string; b: string }[] = [];
  for (const pair of pairs) {
    if (!pair || typeof pair.a !== "string" || typeof pair.b !== "string" || used.has(pair.a) || used.has(pair.b)) continue;
    const i = workout.exercises.findIndex((ex) => ex.id === pair.a);
    const first = workout.exercises[i], second = workout.exercises[i + 1];
    if (i < 0 || !first || !second || second.id !== pair.b ||
        first.category !== "strength" || second.category !== "strength" ||
        first.seconds || second.seconds || first.sets !== second.sets || first.sets < 1) continue;
    used.add(pair.a); used.add(pair.b);
    result.push({ a: pair.a, b: pair.b });
  }
  return result;
}

export function activeSuperset(session: V2Session) {
  const id = session.workout.exercises[session.exerciseIndex]?.id;
  return session.supersetPairs?.find((pair) => pair.a === id || pair.b === id);
}

function advance(session: V2Session): V2Session {
  const exercise = session.workout.exercises[session.exerciseIndex];
  if (!exercise) return { ...session, phase: "complete", running: false };
  const pair = activeSuperset(session);
  if (pair?.a === exercise.id) {
    return { ...session, exerciseIndex: session.exerciseIndex + 1, phase: "transition", phaseSecondsLeft: 8, running: true };
  }
  if (pair?.b === exercise.id) {
    const rest = exercise.restSeconds;
    const anotherRound = session.setIndex + 1 < exercise.sets;
    const nextIndex = session.exerciseIndex + (anotherRound ? -1 : 1);
    if (nextIndex < session.workout.exercises.length) {
      const next = { ...session, exerciseIndex: nextIndex, setIndex: anotherRound ? session.setIndex + 1 : 0 };
      return rest > 0 ? { ...next, phase: "rest", phaseSecondsLeft: rest, running: true } : beginWork(next);
    }
    return { ...session, phase: "complete", running: false, phaseSecondsLeft: null };
  }

  if (session.setIndex + 1 < exercise.sets) {
    return {
      ...session,
      phase: exercise.restSeconds ? "rest" : "work",
      setIndex: session.setIndex + 1,
      phaseSecondsLeft: exercise.restSeconds || exercise.seconds || null,
      running: true,
    };
  }

  if (session.exerciseIndex + 1 < session.workout.exercises.length) {
    return {
      ...session,
      phase: "transition",
      exerciseIndex: session.exerciseIndex + 1,
      setIndex: 0,
      phaseSecondsLeft: 8,
      running: true,
    };
  }

  return { ...session, phase: "complete", running: false, phaseSecondsLeft: null };
}

function updateSetEntry(
  session: V2Session,
  exerciseId: string,
  setIndex: number,
  patch: { reps?: number | null; cleanForm?: boolean | null },
): V2Session {
  const exercise = session.workout.exercises.find((item) => item.id === exerciseId);
  const size = Math.max(exercise?.sets ?? 0, setIndex + 1);
  const current = session.setResults[exerciseId] ?? [];
  const next = Array.from({ length: size }, (_, index) => ({
    reps: current[index]?.reps ?? null,
    cleanForm: current[index]?.cleanForm ?? null,
  }));
  next[setIndex] = { ...next[setIndex], ...patch };
  return {
    ...session,
    setResults: { ...session.setResults, [exerciseId]: next },
  };
}

export function v2SessionReducer(session: V2Session, action: V2Action): V2Session {
  switch (action.type) {
    case "restore":
      return { ...action.session, running: false, clearedExerciseIds: [], planConfirmed: false, trainingProfile: action.session.trainingProfile === "general" ? "general" : "recovery", supersetPairs: validSupersetPairs(action.session.workout, action.session.supersetPairs) };
    case "set-mode":
      return { ...session, mode: action.mode };
    case "select-exercise": {
      if (action.exerciseIndex < 0 || action.exerciseIndex >= session.workout.exercises.length) {
        return session;
      }
      // Keep in-progress paired rounds intact; skipping a pair is explicit.
      if (session.supersetPairs.length) return session;
      // Selecting a movement is preview only. No automatic start or implicit clearance.
      return {
        ...session, exerciseIndex: action.exerciseIndex, setIndex: 0,
        phase: "ready", phaseSecondsLeft: null, running: false,
      };
    }
    case "configure-supersets": {
      if (session.running || session.phase !== "ready" || session.completedSetIds.length) return session;
      return { ...session, supersetPairs: validSupersetPairs(session.workout, action.pairs),
        exerciseIndex: 0, setIndex: 0, clearedExerciseIds: [], planConfirmed: false };
    }
    case "set-training-profile":
      if (session.running || session.phase === "complete" || session.trainingProfile === action.profile) return session;
      return { ...session, trainingProfile: action.profile, planConfirmed: false, clearedExerciseIds: [] };
    case "confirm-plan":
      if (session.running || session.phase === "complete" || session.trainingProfile !== "general" ||
          action.workoutId !== session.workout.id) return session;
      return { ...session, planConfirmed: true };
    case "confirm-movement": {
      if (session.running || session.phase === "complete" ||
          action.workoutId !== session.workout.id || action.exerciseIndex !== session.exerciseIndex) return session;
      const exercise = session.workout.exercises[session.exerciseIndex];
      if (!exercise || movementConfirmed(session)) return session;
      return { ...session, clearedExerciseIds: [...(session.clearedExerciseIds ?? []), exercise.id] };
    }
    case "skip-exercise": {
      if (session.phase === "complete") return session;
      const pair = activeSuperset(session);
      const nextIndex = session.exerciseIndex + (pair?.a === session.workout.exercises[session.exerciseIndex]?.id ? 2 : 1);
      if (nextIndex >= session.workout.exercises.length)
        return { ...session, phase: "complete", running: false, phaseSecondsLeft: null };
      return { ...session, exerciseIndex: nextIndex, setIndex: 0,
        phase: "ready", running: false, phaseSecondsLeft: null };
    }
    case "set-target-weight":
      return {
        ...session,
        targetWeights: {
          ...session.targetWeights,
          [action.exerciseId]: Math.max(0, action.weight),
        },
      };
    case "set-reps":
      return updateSetEntry(session, action.exerciseId, action.setIndex, { reps: action.reps });
    case "set-form":
      return updateSetEntry(session, action.exerciseId, action.setIndex, {
        cleanForm: action.cleanForm,
      });
    case "start":
      if (session.phase === "complete" || !movementConfirmed(session)) return session;
      return session.phase === "ready" ? beginWork(session) : { ...session, running: true };
    case "pause":
      return { ...session, running: false };
    case "tick": {
      if (!session.running) return session;
      const next = { ...session, elapsedSeconds: session.elapsedSeconds + 1 };
      if (session.phaseSecondsLeft === null) return next;
      const left = Math.max(0, session.phaseSecondsLeft - 1);
      if (left > 0) return { ...next, phaseSecondsLeft: left };
      if (session.phase === "rest" || session.phase === "transition") return beginWork(next);
      if (session.phase === "work") {
        const completedSetIds = session.completedSetIds.includes(setKey(session))
          ? session.completedSetIds
          : [...session.completedSetIds, setKey(session)];
        return advance({ ...next, completedSetIds });
      }
      return next;
    }
    case "camera-complete": {
      const exercise = session.workout.exercises[session.exerciseIndex];
      const target = cameraAutoTarget(exercise);
      if (!session.running || session.phase !== "work" || !movementConfirmed(session) || target === null ||
          action.workoutId !== session.workout.id || action.exerciseIndex !== session.exerciseIndex ||
          action.setIndex !== session.setIndex || !Number.isInteger(action.reps) ||
          action.reps !== target || session.completedSetIds.includes(setKey(session))) return session;
      const existing = session.setResults[exercise.id]?.[session.setIndex];
      if (existing?.reps != null) return session;
      const logged = updateSetEntry(session, exercise.id, session.setIndex, { reps: action.reps });
      return advance({ ...logged, completedSetIds: [...logged.completedSetIds, setKey(session)] });
    }
    case "complete-set": {
      if (!session.running || session.phase !== "work" || !movementConfirmed(session)) return session;
      const completedSetIds = session.completedSetIds.includes(setKey(session))
        ? session.completedSetIds
        : [...session.completedSetIds, setKey(session)];
      return advance({ ...session, completedSetIds });
    }
    case "next":
      return session.running && session.phase === "work" && movementConfirmed(session) ? advance(session) : session;
    case "reset":
      return { ...createV2Session(action.workout), trainingProfile: session.trainingProfile };
  }
}
