import type { V2Exercise } from "./types";
import { effectiveSets, type WorkoutLog } from "./workout-log";

type PreviousSet = { set: number; reps: number | null; actualLbs: number | null; cleanForm: boolean | null; corrected: boolean };
export type PreviousStrength = { id: string; day: string; ended: boolean; sets: PreviousSet[] };
export type LoadReview = { status: "insufficient" | "repeat" | "review" | "held"; previousLoad: number | null; qualifyingDays: number; message: string };

function validLoad(value: unknown): number | null {
  return typeof value === "number" && Number.isFinite(value) && value >= 0 ? value : null;
}
function validReps(value: unknown): number | null {
  return typeof value === "number" && Number.isSafeInteger(value) && value >= 0 ? value : null;
}
function validDay(day: string, today: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day) || day > today) return false;
  const d = new Date(day + "T00:00:00Z");
  return Number.isFinite(d.valueOf()) && d.toISOString().slice(0,10) === day;
}

/** Match the exact exercise, not a similar movement, machine or planned load.
 * Keep the most recent recorded attempt, even if it was incomplete.
 * Saved history is newest-first; stable day sorting preserves same-day order.
 */
export function previousStrengthSessions(logs: WorkoutLog[], exercise: V2Exercise | undefined, currentId: string, today: string): PreviousStrength[] {
  if (!exercise || exercise.category !== "strength" || exercise.seconds !== undefined) return [];
  const seen = new Set<string>();
  const attempts: PreviousStrength[] = [];
  for (const log of [...logs].sort((a,b)=>b.day.localeCompare(a.day))) {
    if (log.id === currentId || seen.has(log.id) || !validDay(log.day,today)) continue;
    seen.add(log.id);
    const sets = effectiveSets(log).filter(s=>s.exerciseId===exercise.id && s.exerciseName===exercise.name &&
      s.prescribedSeconds===null && Number.isSafeInteger(s.set) && s.set>0 && s.key===exercise.id+":"+(s.set-1))
      .map(s=>({set:s.set,reps:validReps(s.reps),actualLbs:validLoad(s.actualLbs),
        cleanForm:typeof s.cleanForm==="boolean"?s.cleanForm:null,corrected:s.corrected}))
      .sort((a,b)=>a.set-b.set);
    if (sets.length) attempts.push({id:log.id,day:log.day,ended:log.ended===true,sets});
  }
  return attempts;
}

function supportedRange(exercise: V2Exercise) {
  const r=exercise.repRange;
  return Boolean(r && r.every(n=>Number.isSafeInteger(n)&&n>0) && r[0]<=r[1] &&
    Number.isSafeInteger(exercise.sets)&&exercise.sets>0 &&
    ["upper","lower","machine"].includes(exercise.loadClass??"") &&
    !exercise.equipment?.some(item=>/\bband\b/i.test(item)));
}
function fullCleanLoad(attempt: PreviousStrength | undefined, exercise: V2Exercise, minimum: number): number | null {
  if (!attempt?.ended || attempt.sets.length !== exercise.sets || !supportedRange(exercise)) return null;
  const load=attempt.sets[0]?.actualLbs;
  if (load===null || load===undefined || load<=0) return null;
  // A manual correction preserves the original form flag. It does not prove
  // the corrected weight/reps had clean form, so don't use it in progression.
  return attempt.sets.every((s,i)=>s.set===i+1 && s.actualLbs===load && s.reps!==null &&
    s.reps>=minimum && s.cleanForm===true && !s.corrected) ? load : null;
}

/** Historical evidence, not a medical clearance or an automatic weight prescription.
 * Use actual, complete, comparable results on distinct dates. A newer
 * incomplete, mixed-load or unconfirmed-form attempt breaks the review streak.
 */
export function reviewRecordedLoad(attempts: PreviousStrength[], exercise: V2Exercise | undefined, allowed: boolean): LoadReview {
  if (!allowed) return {status:"held",previousLoad:null,qualifyingDays:0,message:"Review movement permissions before reusing or changing a load."};
  if (!exercise?.repRange || exercise.category!=="strength" || !supportedRange(exercise) || !attempts.length)
    return {status:"insufficient",previousLoad:null,qualifyingDays:0,message:"Log actual reps, weight and form to compare future sessions."};
  const first=attempts[0]!;
  const same=fullCleanLoad(first,exercise,exercise.repRange[0]);
  if (same===null)
    return {status:"insufficient",previousLoad:null,qualifyingDays:0,message:"Last attempt needs complete, comparable actual sets and confirmed form before reviewing load. Do not assume the target was lifted."};
  const upper=exercise.repRange[1];
  const latestTop=fullCleanLoad(first,exercise,upper);
  // A different same-day attempt is not a second training day. If it
  // contradicts the latest result, don't skip it to create a clean streak.
  const next=attempts[1];
  const secondTop=next && next.day!==first.day && fullCleanLoad(next,exercise,upper)===same;
  if (latestTop===same && secondTop)
    return {status:"review",previousLoad:same,qualifyingDays:2,message:"Two separate recorded training days reached the top of this rep range at the same actual weight. Review the smallest available load change only with the same equipment and load convention, if comfortable and permitted. Keep the same load if unsure."};
  return {status:"repeat",previousLoad:same,qualifyingDays:latestTop===same?1:0,message:latestTop===same?
    "One comparable training day reached the top of the range. Review the same recorded load with the same equipment before changing it.":
    "The last complete sets met the minimum target at the same actual load. Review that load and build consistent technique."};
}
