import { V2_WORKOUTS } from "./catalog";
import type { V2Workout } from "./types";
import type { GoalArea, GoalProfile } from "./physique-recommendations";

export const SUPPORTED_CANDIDATES = ["chest-press","shoulder-press","incline-press","lat-pulldown"] as const;
type SupportedId = (typeof SUPPORTED_CANDIDATES)[number];
export type AdaptiveProfile = GoalProfile & { approvedMovements?: string[] };
const pool = V2_WORKOUTS.flatMap(w => w.exercises);
const areaMap: Record<string, GoalArea[]> = {
  "chest-press":["Chest"], "incline-press":["Chest"],
  "shoulder-press":["Shoulders"], "lateral-raise":["Shoulders"],
  "lat-pulldown":["Back"], "seated-row":["Back"],
  "curl":["Arms"], "triceps-pressdown":["Arms"],
  "v-sit-crunch":["Core"], "leg-press":["Thighs"],
  "leg-extension":["Thighs"], "calf-raise":["Calves"],
};
export const supportedMovementOptions = SUPPORTED_CANDIDATES.map(id => ({id, name:pool.find(e=>e.id===id)!.name}));
const isAllowed = (id: string, profile: AdaptiveProfile) =>
  Object.hasOwn(areaMap,id) && (profile.clearance === "cleared" ||
    (SUPPORTED_CANDIDATES.includes(id as SupportedId) && (profile.approvedMovements ?? []).includes(id)));
const prefix = "goal-v1:";
export function restoreGoalSession(id: string, profile: AdaptiveProfile): V2Workout | undefined {
  if (!id.startsWith(prefix)) return undefined;
  const [tag, setText, ...ids] = id.split(":");
  const sets = Number(setText);
  if (tag !== "goal-v1" || ![1,2,3].includes(sets) || (profile.clearance !== "cleared" && sets > 2) || ids.length < 1 || ids.length > 5 || new Set(ids).size !== ids.length || ids.some(x=>!isAllowed(x,profile))) return undefined;
  const exercises = ids.map(x=>pool.find(e=>e.id===x));
  if (exercises.some(e=>!e)) return undefined;
  return { id, title:"Flex · Personalized session", focus:"Goal-matched exercises · review setup and prescribed limits", exercises:exercises.map(e=>({...e!,sets:Math.min(sets,e!.sets), restSeconds:Math.max(60,e!.restSeconds)})) };
}
export function buildGoalSession(profile: AdaptiveProfile, recoveryConcern: boolean): V2Workout | undefined {
  if (!profile.priorities.length) return undefined;
  const priority = new Set(profile.priorities);
  const eligible = Object.keys(areaMap).filter(id=>isAllowed(id,profile));
  const matches = eligible.filter(id=>areaMap[id].some(a=>priority.has(a)));
  if (!matches.length) return undefined;
  // Cover distinct requested muscle groups before repeating a group.
  const selected: string[] = [];
  for (const area of profile.priorities) {
    const id = matches.find(x=>areaMap[x].includes(area) && !selected.includes(x));
    if (id && selected.length < 5) selected.push(id);
  }
  // A balanced session includes a push and pull when available, without
  // exceeding five movements or silently adding an unapproved exercise.
  for (const id of ["chest-press","lat-pulldown",...matches]) {
    if (selected.length >= (recoveryConcern ? 3 : 5)) break;
    if (eligible.includes(id) && !selected.includes(id)) selected.push(id);
  }
  const sets = recoveryConcern ? 1 : profile.clearance === "restricted" ? 2 : 3;
  return restoreGoalSession(prefix+sets+":"+selected.slice(0,recoveryConcern?3:5).join(":"),profile);
}

// Quick review of the exact saved, individually permitted movement IDs.
// This is a candidate for explicit review, not new clearance or an auto-start.
export function buildPermittedSession(profile: AdaptiveProfile): V2Workout | undefined {
  if (profile.clearance !== "restricted") return undefined;
  const ids = SUPPORTED_CANDIDATES.filter(id=>isAllowed(id,profile));
  if (!ids.length) return undefined;
  return restoreGoalSession(prefix+"1:"+ids.join(":"),profile);
}
