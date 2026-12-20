import type { V2Session } from "./types";

export const FLEX_HISTORY_KEY = "m3-flex:v2:workout-history:v1";
export type SetLog = { key: string; exerciseId: string; exerciseName: string; set: number; reps: number | null; actualLbs: number | null; targetLbs: number | null; prescribedSeconds: number | null; cleanForm: boolean | null };
export type WorkoutLog = { id: string; day: string; title: string; ended: boolean; elapsedSeconds: number; expectedSets: number; sets: SetLog[] };
type Store = Pick<Storage,"getItem"|"setItem">;

function validNumber(value: unknown): number | null {
  return typeof value === "number" && Number.isFinite(value) && value >= 0 ? value : null;
}
/** Planned weights, video repetitions and unverified estimates are never treated
 * as actual user performance. Only completed set IDs enter history. */
export function historySnapshot(id: string, day: string, session: V2Session, actualWeights: Record<string, number>): WorkoutLog {
  const completed = new Set(session.completedSetIds);
  const sets = session.workout.exercises.flatMap(exercise =>
    Array.from({length:exercise.sets}, (_,i): SetLog => {
      const key=exercise.id+":"+i;
      const result=session.setResults[exercise.id]?.[i];
      return { key,exerciseId:exercise.id,exerciseName:exercise.name,set:i+1,
        reps:validNumber(result?.reps),actualLbs:validNumber(actualWeights[key]),
        targetLbs:validNumber(session.targetWeights[exercise.id]),prescribedSeconds:validNumber(exercise.seconds),
        cleanForm:typeof result?.cleanForm==="boolean"?result.cleanForm:null };
    }).filter(set=>completed.has(set.key))
  );
  return { id,day,title:session.workout.title,ended:session.phase==="complete",
    elapsedSeconds:Math.max(0,session.elapsedSeconds),
    expectedSets:session.workout.exercises.reduce((n,e)=>n+e.sets,0),sets };
}
export function readWorkoutLogs(storage: Store): WorkoutLog[] {
  const raw=storage.getItem(FLEX_HISTORY_KEY);
  if (!raw) return [];
  const parsed:unknown=JSON.parse(raw);
  if (!Array.isArray(parsed) || parsed.some(item=>!item || typeof item.id!=="string" || typeof item.day!=="string" || !Array.isArray(item.sets)))
    throw new Error("Saved history could not be read. Existing data was not overwritten.");
  return parsed as WorkoutLog[];
}
export function saveWorkoutLog(storage: Store, log: WorkoutLog): void {
  if (!log.sets.length && !log.ended) return;
  const history=readWorkoutLogs(storage);
  const index=history.findIndex(item=>item.id===log.id);
  // Upsert one stable ID so refresh, completion, and checkpoint writes cannot duplicate a workout.
  if (index>=0) history[index]=log; else history.unshift(log);
  storage.setItem(FLEX_HISTORY_KEY, JSON.stringify(history));
}
export function loggedVolume(log: WorkoutLog): number {
  return log.sets.reduce((n,s)=>n+(s.actualLbs!==null && s.reps!==null?s.actualLbs*s.reps:0),0);
}
