import type { V2Session } from "./types";

export const FLEX_HISTORY_KEY = "m3-flex:v2:workout-history:v1";
export type SetLog = { key: string; exerciseId: string; exerciseName: string; set: number; reps: number | null; actualLbs: number | null; targetLbs: number | null; prescribedSeconds: number | null; cleanForm: boolean | null };
export type SetCorrection = { key: string; reps: number | null; actualLbs: number | null; note: string };
export type WorkoutLog = { id: string; day: string; title: string; ended: boolean; elapsedSeconds: number; expectedSets: number; sets: SetLog[]; corrections?: SetCorrection[] };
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
  if (!Array.isArray(parsed) || parsed.some(item=>!item || typeof item.id!=="string" || typeof item.day!=="string" || !Array.isArray(item.sets)
    || item.sets.some((set:unknown)=>!set || typeof set!=="object" || typeof (set as SetLog).key!=="string")
    || (item.corrections!==undefined && (!Array.isArray(item.corrections) ||
      item.corrections.some((c:SetCorrection)=>!c || typeof c.key!=="string" || typeof c.note!=="string" ||
        (c.reps!==null && (!Number.isSafeInteger(c.reps)||c.reps<0)) ||
        (c.actualLbs!==null && validNumber(c.actualLbs)===null)) ))))
    throw new Error("Saved history could not be read. Existing data was not overwritten.");
  return parsed as WorkoutLog[];
}
export function saveWorkoutLog(storage: Store, log: WorkoutLog): void {
  if (!log.sets.length && !log.ended) return;
  const history=readWorkoutLogs(storage);
  const index=history.findIndex(item=>item.id===log.id);
  // Upsert one stable ID so refresh, completion, and checkpoint writes cannot duplicate a workout.
  if (index>=0) {
    const previous=history[index];
    // A stale paused checkpoint must not regress an ended session. Keep
    // manual corrections separate from the original automatically logged set.
    if (previous.ended && !log.ended) return;
    history[index]={...log, corrections:previous.corrections ?? log.corrections};
  } else history.unshift(log);
  storage.setItem(FLEX_HISTORY_KEY, JSON.stringify(history));
}
/** View corrections without discarding the original record or target. */
export function effectiveSets(log: WorkoutLog): (SetLog & {note: string; corrected: boolean})[] {
  return log.sets.map(set=>{
    const correction=log.corrections?.find(c=>c.key===set.key);
    return {...set, reps:correction?correction.reps:set.reps,
      actualLbs:correction?correction.actualLbs:set.actualLbs,
      note:correction?.note??"", corrected:!!correction};
  });
}
export function correctWorkoutSet(storage: Store, workoutId: string, correction: SetCorrection): WorkoutLog[] {
  if ((correction.reps!==null && (!Number.isSafeInteger(correction.reps)||correction.reps<0)) ||
      (correction.actualLbs!==null && validNumber(correction.actualLbs)===null) ||
      typeof correction.note!=="string" || correction.note.length>500)
    throw new Error("Enter whole, nonnegative reps, a nonnegative weight, and notes up to 500 characters.");
  const history=readWorkoutLogs(storage);
  const workout=history.find(item=>item.id===workoutId);
  if (!workout?.ended || !workout.sets.some(set=>set.key===correction.key))
    throw new Error("Only a recorded set in an ended workout can be corrected here.");
  workout.corrections=[...(workout.corrections??[]).filter(c=>c.key!==correction.key), {...correction,note:correction.note.trim()}];
  storage.setItem(FLEX_HISTORY_KEY,JSON.stringify(history));
  return history;
}
export function loggedVolume(log: WorkoutLog): number {
  return effectiveSets(log).reduce((n,s)=>{
    const lbs=validNumber(s.actualLbs), reps=validNumber(s.reps);
    return n+(lbs!==null && reps!==null?lbs*reps:0);
  },0);
}
/** Count distinct recorded training dates, not days with a merely prescribed workout. */
export function trainingFrequency(logs: WorkoutLog[], today: string) {
  const date=Date.parse(today+"T00:00:00Z");
  const dayMs=86400000;
  const days=Array.from(new Set(logs.filter(log=>log.sets.length>0).map(log=>log.day))).sort().reverse();
  const recent=(n:number)=>days.filter(day=>{
    const delta=(date-Date.parse(day+"T00:00:00Z"))/dayMs;
    return delta>=0 && delta<n;
  }).length;
  return {days,days7:recent(7),days28:recent(28)};
}
/** Exercise-specific best actual load with at least one recorded rep. Timed
 * moves and missing/target-only weights cannot produce a lifting record. */
export function exerciseRecords(logs: WorkoutLog[]) {
  type RecordEntry={exerciseId:string; name:string; weight:number; reps:number; day:string};
  const best=new Map<string,RecordEntry>(), latest=new Map<string,RecordEntry>();
  const ordered=[...logs].sort((a,b)=>b.day.localeCompare(a.day));
  for (const log of ordered) for (const set of effectiveSets(log)) {
    const weight=validNumber(set.actualLbs), reps=validNumber(set.reps);
    if (set.prescribedSeconds!==null || weight===null || weight<=0 || reps===null || reps<=0) continue;
    const record={exerciseId:set.exerciseId,name:set.exerciseName,weight,reps,day:log.day};
    const prior=best.get(set.exerciseId);
    if (!prior || weight>prior.weight || (weight===prior.weight&&reps>prior.reps)) best.set(set.exerciseId,record);
    if (!latest.has(set.exerciseId)) latest.set(set.exerciseId,record);
  }
  return Array.from(best.values()).sort((a,b)=>a.name.localeCompare(b.name)).map(record=>({...record,latest:latest.get(record.exerciseId)!}));
}
