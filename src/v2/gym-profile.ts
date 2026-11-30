import type {V2Exercise,V2Workout} from "./types";
import {workoutFootageLane} from "./training-scenes";
export const GYM_EQUIPMENT=[
 {id:"tower-200",label:"Body by Jake Tower 200",aliases:["tower 200","resistance system","resistance bands","bands"]},
 {id:"weider-bench",label:"Weider Pro adjustable bench",aliases:["incline bench","flat bench","bench","adjustable bench"]},
 {id:"dumbbells",label:"Dumbbells",aliases:["dumbbells","dumbbell"]},
 {id:"barbell",label:"Barbell and plates",aliases:["barbell"]},
 {id:"rack",label:"Squat rack",aliases:["squat rack"]},
 {id:"cable",label:"Cable station and attachments",aliases:["cable","cable station"]},
 {id:"leg-extension",label:"Leg extension attachment / machine",aliases:["leg extension machine"]},
 {id:"leg-curl",label:"Lying leg curl machine",aliases:["lying leg curl machine"]},
 {id:"captains-chair",label:"Captain's chair",aliases:["captain's chair"]},
 {id:"pull-up",label:"Pull-up / chin-up bar",aliases:["chin-up bar","pull-up bar"]},
 {id:"decline-bench",label:"Decline-capable bench",aliases:["decline bench"]},
 {id:"heavy-bag",label:"Heavy bag",aliases:["heavy bag","boxing bag"]},
 {id:"battle-ropes",label:"Battle ropes",aliases:["battle ropes"]},
 {id:"treadmill",label:"Treadmill",aliases:["treadmill"]},
 {id:"mat",label:"Exercise mat",aliases:["mat"]},
 {id:"wide-grip",label:"Wide-grip cable attachment",aliases:["wide-grip attachment"]},
] as const;
export type GymEquipmentStatus="available"|"unavailable"|"unconfirmed";
export type GymProfile=Record<string,GymEquipmentStatus>;
export type LegTrainingMode="light"|"clinician-cleared";
export function equipmentStatus(profile:GymProfile|undefined,id:string):GymEquipmentStatus{
 const value=profile?.[id];
 return value==="available"||value==="unavailable"?value:"unconfirmed";
}
export function equipmentNeeds(exercise:V2Exercise|undefined,profile:GymProfile|undefined){
 return (exercise?.equipment??[]).map(label=>{
  const item=GYM_EQUIPMENT.find(e=>e.aliases.some(a=>a===label.trim().toLowerCase()));
  return {label,id:item?.id??null,status:item?equipmentStatus(profile,item.id):"unconfirmed" as const};
 });
}
/** Do not change the original prescription or order, or permit cast programs to
 * become unrestricted. A future mode is explicitly confirmed per session;
 * it is never medical clearance or restored from a saved workout. */
export function regularLoadPolicy(workout:V2Workout,mode:LegTrainingMode):V2Workout {
 if(workoutFootageLane(workout.id)==="cast"||mode!=="clinician-cleared")return workout;
 return {...workout,exercises:workout.exercises.map(e=>e.limitedLegLoading?{
  ...e,limitedLegLoading:false,
  // Preserve conservative warmups; do not resurrect old heavy targets.
  warmupStyle:"none",cues:["Resume resistance only within your clinician-approved progression. Start conservatively; do not reuse previous heavy targets.",...e.cues.filter(c=>!/^Light (leg loading|resistance) only/.test(c))]
 }:e)};
}
