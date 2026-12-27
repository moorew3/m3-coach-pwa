import { V2_WORKOUTS } from "./catalog";
import type { V2Exercise, V2Workout } from "./types";
import type { WorkoutLog } from "./workout-log";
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
const weakPrefix = prefix + "weak:";
export const WEAK_POINT_AREAS: readonly GoalArea[] = ["Chest","Shoulders","Back","Arms","Core","Thighs","Calves"];
const validWeakArea = (area: string): area is GoalArea => WEAK_POINT_AREAS.some(x=>x===area);

function weakWorkout(id: string, area: GoalArea, ids: string[], profile: AdaptiveProfile): V2Workout | undefined {
  if (!validWeakArea(area) || ids.length < 1 || ids.length > 2 || new Set(ids).size !== ids.length ||
      ids.some(x=>!isAllowed(x,profile) || !areaMap[x].includes(area))) return undefined;
  const exercises=ids.map(x=>pool.find(e=>e.id===x));
  if (exercises.some(e=>!e)) return undefined;
  return {id,title:"Flex · Optional " + area.toLowerCase() + " weak-point review",
    focus:"Optional short session · one controlled set per movement · no automatic start or load increase",
    exercises:exercises.map(e=>({...e!,sets:1,restSeconds:Math.max(60,e!.restSeconds),
      cues:[...e!.cues,"Only use permitted positions, range and loading. Keep effort comfortable; stop for discomfort."]}))};
}
export function restoreGoalSession(id: string, profile: AdaptiveProfile): V2Workout | undefined {
  if (!id.startsWith(prefix)) return undefined;
  if (id.startsWith(weakPrefix)) {
    const [area,...ids]=id.slice(weakPrefix.length).split(":");
    return validWeakArea(area) ? weakWorkout(id,area,ids,profile) : undefined;
  }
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

// Existing recorded set IDs, not estimates of muscle strength. A movement can
// stress multiple areas; conservative overlap prevents an extra same-area
// session when those areas were trained today or yesterday. Unknown recent
// exercise evidence blocks a recommendation rather than guessing recovery.
const historyMotionAreas: Record<string, readonly GoalArea[]> = {
  chestPress:["Chest","Shoulders","Arms"], inclinePress:["Chest","Shoulders","Arms"],
  inclineDumbbellPress:["Chest","Shoulders","Arms"], pushUp:["Chest","Shoulders","Arms"],
  shoulderPress:["Shoulders","Arms"], lateralRaise:["Shoulders"], frontRaise:["Shoulders"],
  tricepsPressdown:["Arms"], latPulldown:["Back","Arms","Shoulders"],
  seatedRow:["Back","Arms","Shoulders"], bentOverRow:["Back","Arms","Shoulders","Core"],
  facePull:["Back","Shoulders","Arms"], bandPullApart:["Back","Shoulders"],
  dumbbellCurl:["Arms"], hammerCurl:["Arms"], alternatingCurl:["Arms"], shrug:["Back","Shoulders"],
  shrugs:["Back","Shoulders"], vSitCrunch:["Core"], sidePlank:["Core"], deadBug:["Core"],
  hangingKneeRaise:["Core"], legPress:["Thighs","Calves"], legExtension:["Thighs"],
  squat:["Thighs","Core"], backSquat:["Thighs","Core"], reverseLunge:["Thighs","Core"],
  calfRaise:["Calves"], gluteBridge:["Thighs","Core"], rdl:["Thighs","Back","Core"],
  romanianDeadlift:["Thighs","Back","Core"], treadmillWalk:["Thighs","Calves"],
  shoulderMobility:["Shoulders"], chestMobility:["Chest","Shoulders"],
  boxingStance:["Thighs","Calves","Core"], jab:["Shoulders","Arms","Core"],
  cross:["Shoulders","Arms","Core"], jabCross:["Shoulders","Arms","Core"],
  guardReset:["Shoulders","Arms","Core"], defensiveReset:["Shoulders","Arms","Core"],
  boxingCombination:["Shoulders","Arms","Core"], shadowboxPunches:["Shoulders","Arms","Core"],
};
type WeakPointReview = {
  status:"ready"|"no-area"|"history-unavailable"|"recent-activity"|"recovery-unconfirmed"|"no-permitted-movement"|"no-reviewed-demo";
  recordedSets7: number | null; workout?: V2Workout;
};
export function buildWeakPointReview(
  profile: AdaptiveProfile, area: GoalArea | "", history: readonly WorkoutLog[] | null,
  today: string, recoveryConfirmed: boolean, historyExercises: readonly V2Exercise[],
  hasReviewedDemo: (exercise: V2Exercise)=>boolean,
): WeakPointReview {
  if (!area || !validWeakArea(area)) return {status:"no-area",recordedSets7:null};
  const days=Date.parse(today+"T00:00:00Z");
  if (!history || !Number.isFinite(days) || !/^\d{4}-\d{2}-\d{2}$/.test(today)) return {status:"history-unavailable",recordedSets7:null};
  const byId=new Map([...historyExercises,...pool].map(e=>[e.id,e]));
  let recordedSets7=0, recent=false, uncertain=false;
  for (const log of history) {
    if (!log.sets.length) continue;
    const day=Date.parse(log.day+"T00:00:00Z");
    if (!Number.isFinite(day) || !/^\d{4}-\d{2}-\d{2}$/.test(log.day) || day>days) return {status:"history-unavailable",recordedSets7:null};
    const age=(days-day)/86400000;
    if (age>=7) continue;
    for (const set of log.sets) {
      const exercise=byId.get(set.exerciseId);
      const areas=exercise && historyMotionAreas[exercise.motionKey];
      if (!areas) {if (age<2) uncertain=true; continue;}
      if (areas.includes(area)) {recordedSets7++;if(age<2)recent=true;}
    }
  }
  if (uncertain) return {status:"history-unavailable",recordedSets7:null};
  if (recent) return {status:"recent-activity",recordedSets7};
  if (!recoveryConfirmed) return {status:"recovery-unconfirmed",recordedSets7};
  const candidates=Object.keys(areaMap).filter(id=>isAllowed(id,profile) && areaMap[id].includes(area));
  if (!candidates.length) return {status:"no-permitted-movement",recordedSets7};
  const ids=candidates.filter(id=>{const e=pool.find(m=>m.id===id);return !!e && hasReviewedDemo(e);}).slice(0,2);
  if (!ids.length) return {status:"no-reviewed-demo",recordedSets7};
  const workout=restoreGoalSession(weakPrefix+area+":"+ids.join(":"),profile);
  return workout ? {status:"ready",recordedSets7,workout} : {status:"no-permitted-movement",recordedSets7};
}

/** Explicit navigation requests only. No model output can start or load a
 * session, and this router never identifies a medically weak muscle. */
export function weakPointReviewRequest(phrase: string): {area: GoalArea | ""} | undefined {
  const q=phrase.trim().toLowerCase().replace(/^(?:hey )?flex[, ]+/,"").replace(/[.!?]+$/,"");
  if (/^(?:let['’]s work on my weaker body parts(?: today)?|what if i want to do some work on my weaker body parts on my rest day|(?:show me|review) (?:an? |my )?weak[- ]point (?:training|session)|what muscle groups need more attention this week)$/.test(q)) return {area:""};
  const match=/^(?:give me|show me|review) a light (chest|shoulders?|back|arms?|core|thighs?|calves) session$/.exec(q);
  if(!match) return undefined;
  const names: Record<string,GoalArea>={chest:"Chest",shoulder:"Shoulders",shoulders:"Shoulders",back:"Back",arm:"Arms",arms:"Arms",core:"Core",thigh:"Thighs",thighs:"Thighs",calves:"Calves"};
  return {area:names[match[1]]};
}
