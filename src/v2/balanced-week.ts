import { ORIGINAL_WEEK_WORKOUTS } from "./original-week-workouts";
import { LOW_IMPACT_STRENGTH, LOW_IMPACT_CARDIO_DRAFT } from "./low-impact-program";
import type { V2Exercise, V2Workout } from "./types";

// Additive plan. Do not change original workout IDs, recordings, media approval,
// saved sessions, or the clinician permission gate.
export const LOW_IMPACT_RULE = "No running, jumping, bouncing or forced pivots.";
const originals = ORIGINAL_WEEK_WORKOUTS.flatMap(workout => workout.exercises);
function existing(id: string): V2Exercise {
  const exercise = originals.find(item => item.id === id);
  if (!exercise) throw new Error("Missing original movement: " + id);
  return exercise;
}
function controlled(exercise: V2Exercise, sets = Math.min(2, exercise.sets)): V2Exercise {
  return { ...exercise, sets, cues: [...exercise.cues, LOW_IMPACT_RULE,
    "Use only clinician-permitted positions, range and loading. Stop for pain or worsening symptoms."] };
}
function preset(id: string, title: string, exercises: V2Exercise[]): V2Workout {
  return { id, title, focus: "Low-impact starting session · controlled effort · " + LOW_IMPACT_RULE,
    exercises: exercises.map(exercise => controlled(exercise)) };
}

export const BALANCED_WEEK_WORKOUTS: V2Workout[] = [
  preset("balanced-week-mon", "Balanced Monday · Push", LOW_IMPACT_STRENGTH[0].exercises),
  preset("balanced-week-wed", "Balanced Wednesday · Pull & legs", [
    existing("wed-lat-pulldown"), existing("wed-seated-row"), existing("wed-curl"),
    existing("wu-glute-bridge"), existing("fri-rdl"),
  ]),
  preset("balanced-week-thu", "Balanced Thursday · Mobility", [
    existing("mob-shoulder"), existing("mob-chest"), existing("thu-dead-bug"),
  ]),
  preset("balanced-week-fri", "Balanced Friday · Full body & core", [
    existing("fri-chest-press"), existing("fri-row"), existing("wu-glute-bridge"),
    existing("fri-rdl"), existing("fri-lateral-raise"), existing("thu-dead-bug"),
  ]),
  preset("balanced-week-sat", "Balanced Saturday · Optional boxing", [
    existing("box-stance"), existing("box-jab"), existing("box-cross"), existing("box-jab-cross"), existing("box-guard-reset"),
  ]),
];

export type BalancedDay = { day: string; title: string; target: string; note: string; workoutId?: string };
export const BALANCED_WEEK: BalancedDay[] = [
  {day:"Monday",title:"Chest, shoulders & triceps",target:"30–45 min",note:"Strength. Optional short comfortable walk afterward.",workoutId:"balanced-week-mon"},
  {day:"Tuesday",title:"Weighted cardio & core",target:"15–30 min",note:LOW_IMPACT_CARDIO_DRAFT.releaseReady ? "Use the released follow-along class at a comfortable pace." : "Full follow-along class is not released yet. Optional comfortable treadmill walking if permitted; no running.",...(LOW_IMPACT_CARDIO_DRAFT.releaseReady ? {workoutId:LOW_IMPACT_CARDIO_DRAFT.workout.id} : {})},
  {day:"Wednesday",title:"Back, biceps & legs",target:"30–45 min",note:"Start with two controlled sets; leg loading only within your prescribed limits.",workoutId:"balanced-week-wed"},
  {day:"Thursday",title:"Cardio & mobility",target:"15–30 min",note:"Comfortable walking or cardio rowing only if your equipment and leg permissions allow it. Load the mobility session below.",workoutId:"balanced-week-thu"},
  {day:"Friday",title:"Full-body strength & core",target:"30–45 min",note:"Controlled resistance, then optional comfortable walking.",workoutId:"balanced-week-fri"},
  {day:"Saturday",title:"Optional boxing",target:"10–30 min",note:"Unweighted punches, stable stance, no kicks, bouncing or forced pivots; rest if needed.",workoutId:"balanced-week-sat"},
  {day:"Sunday",title:"Rest",target:"Rest",note:"Recovery day. No required exercise or session."},
];
export function balancedDay(date = new Date()): BalancedDay {
  const weekday = new Intl.DateTimeFormat("en-US", {weekday:"long",timeZone:"America/Denver"}).format(date);
  return BALANCED_WEEK.find(day => day.day === weekday) ?? BALANCED_WEEK[0];
}
