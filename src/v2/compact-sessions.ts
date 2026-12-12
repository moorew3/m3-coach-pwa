import type { V2Workout } from "./types";

export const MAX_SESSION_EXERCISES = 6;

/** Keep every original movement and prescription; only split the selectable sessions. */
export function compactSessions(workout: V2Workout): V2Workout[] {
  const total = workout.exercises.length;
  if (total <= MAX_SESSION_EXERCISES) return [workout];
  const count = Math.ceil(total / MAX_SESSION_EXERCISES);
  const sizes = Array.from({length:count},(_,i)=>Math.floor(total/count)+(i<total%count?1:0));
  const groups: number[][] = sizes.map(()=>[]);
  // Distribute the original warm-up movements across the shorter sessions
  // instead of putting all warm-ups into the first block.
  let next = 0;
  const warmups = workout.exercises.map((e,i)=>({e,i})).filter(({e})=>e.id.startsWith("wu-"));
  const warmupIndices = new Set(warmups.map(({i})=>i));
  for (const {i} of warmups) {
    while (groups[next].length >= sizes[next]) next=(next+1)%count;
    groups[next].push(i);
    next=(next+1)%count;
  }
  next=0;
  for (let i=0;i<total;i++) {
    if (warmupIndices.has(i)) continue;
    while(groups[next].length>=sizes[next]) next++;
    groups[next].push(i);
  }
  return groups.map((indices,i)=>({
    id:workout.id+":part-"+(i+1),
    title:workout.title+" · "+String.fromCharCode(65+i),
    focus:indices.length+" movements · rotating session "+(i+1)+" of "+count+" · other movements on separate training days",
    exercises:indices.sort((a,b)=>a-b).map(index=>workout.exercises[index]),
  }));
}
export function rotatingSession(workout: V2Workout, week: number): V2Workout {
  const sessions=compactSessions(workout);
  const index=((Math.floor(week)%sessions.length)+sessions.length)%sessions.length;
  return sessions[index];
}
export function trainingWeek(date = new Date()): number {
  const parts=new Intl.DateTimeFormat("en-US",{timeZone:"America/Denver",year:"numeric",month:"numeric",day:"numeric"}).formatToParts(date);
  const get=(type:string)=>Number(parts.find(p=>p.type===type)?.value);
  const day=Date.UTC(get("year"),get("month")-1,get("day"))/86400000;
  // 1970-01-05 was Monday; change rotations only on local Mondays.
  return Math.floor((day-4)/7);
}
