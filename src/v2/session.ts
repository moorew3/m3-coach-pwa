import type { V2Exercise, V2Mode, V2Session, V2Workout } from "./types";

export type V2Action =
  | { type: "restore"; session: V2Session }
  | { type: "set-mode"; mode: V2Mode }
  | { type: "select-exercise"; exerciseIndex: number }
  | { type: "set-target-weight"; exerciseId: string; weight: number }
  | { type: "set-reps"; exerciseId: string; setIndex: number; reps: number | null }
  | { type: "set-form"; exerciseId: string; setIndex: number; cleanForm: boolean | null }
  | { type: "start" }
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

function beginWork(session: V2Session): V2Session {
  const exercise = session.workout.exercises[session.exerciseIndex];
  return {
    ...session,
    phase: "work",
    running: true,
    phaseSecondsLeft: exercise?.seconds ?? null,
  };
}

function advance(session: V2Session): V2Session {
  const exercise = session.workout.exercises[session.exerciseIndex];
  if (!exercise) return { ...session, phase: "complete", running: false };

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
      return { ...action.session, running: false };
    case "set-mode":
      return { ...session, mode: action.mode };
    case "select-exercise": {
      if (action.exerciseIndex < 0 || action.exerciseIndex >= session.workout.exercises.length) {
        return session;
      }
      const selected = session.workout.exercises[action.exerciseIndex];
      // Browsing exercises during an active workout must not silently pause the
      // session. Keep the workout live and start the selected movement at set 1.
      // When already paused/not started, selection remains a READY preview.
      return session.running
        ? {
            ...session,
            exerciseIndex: action.exerciseIndex,
            setIndex: 0,
            phase: "work",
            phaseSecondsLeft: selected?.seconds ?? null,
            running: true,
          }
        : {
            ...session,
            exerciseIndex: action.exerciseIndex,
            setIndex: 0,
            phase: "ready",
            phaseSecondsLeft: null,
            running: false,
          };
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
      if (!session.running || session.phase !== "work" || target === null ||
          action.workoutId !== session.workout.id || action.exerciseIndex !== session.exerciseIndex ||
          action.setIndex !== session.setIndex || !Number.isInteger(action.reps) ||
          action.reps !== target || session.completedSetIds.includes(setKey(session))) return session;
      const existing = session.setResults[exercise.id]?.[session.setIndex];
      if (existing?.reps != null) return session;
      const logged = updateSetEntry(session, exercise.id, session.setIndex, { reps: action.reps });
      return advance({ ...logged, completedSetIds: [...logged.completedSetIds, setKey(session)] });
    }
    case "complete-set": {
      const completedSetIds = session.completedSetIds.includes(setKey(session))
        ? session.completedSetIds
        : [...session.completedSetIds, setKey(session)];
      return advance({ ...session, completedSetIds });
    }
    case "next":
      return advance(session);
    case "reset":
      return createV2Session(action.workout);
  }
}
