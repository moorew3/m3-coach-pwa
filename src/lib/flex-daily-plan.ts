import type { AppState } from "./store";
import type { V2Workout } from "../v2/types";
export type DailyCheck = {date:string; readiness:"unknown"|"ready"|"low-energy"|"symptoms"; focus:"strength"|"martial arts"|"conditioning"|"mobility"; lane:"unknown"|"cast"|"no-cast"};
export function dailyCheck(raw:DailyCheck|undefined,date:string):DailyCheck{
 return {date,readiness:raw?.date===date&&["ready","low-energy","symptoms"].includes(raw.readiness)?raw.readiness:"unknown",
 focus:raw?.date===date&&["martial arts","conditioning","mobility"].includes(raw.focus)?raw.focus:"strength",
 lane:raw?.date===date&&["cast","no-cast"].includes(raw.lane)?raw.lane:"unknown"};
}
export function dailyPlan(state:AppState,date:string,programs:readonly (V2Workout & {footageLane:"cast"|"no-cast"})[]){
 const check=dailyCheck(state.flexDailyCheck,date);
 // Only explicit completed records from the existing canonical tracker; no inferred
 // training from nutrition or camera data. V2 per-workout snapshots are separate.
 const todayCompleted=Object.values(state.days??{}).some(d=>d.completed&&d.completedAt?.slice(0,10)===date);
 const active=Object.values(state.days??{}).some(d=>!d.completed&&Boolean(d.startedAt));
 const result=(headline:string,detail:string,workoutId:string|null=null)=>({check,headline,detail,workoutId});
 if(check.readiness==="symptoms")return result("Stop and review symptoms","Do not begin exercise with concerning symptoms; seek appropriate medical advice. Chest pain, fainting or trouble breathing can require emergency care.");
 if(check.readiness==="low-energy")return result("Recovery first","Consider rest or clinician-permitted gentle mobility. Do not automatically increase intensity.");
 if(check.readiness!=="ready")return result("How are you feeling today?","Confirm readiness before choosing a program. This is not medical clearance.");
 if(active||todayCompleted)return result("Review your logged training","Resume or review the existing session rather than automatically adding another workout.");
 if(state.nutrition[date]?.trainingDay===false)return result("Rest day selected","Keep your saved rest-day targets unless you deliberately change the day type.");
 if(check.lane==="unknown")return result("Choose your current training lane","Select the footage lane matching your current restrictions. Existing workout clearance checks still apply.");
 const eligible=programs.filter(w=>w.footageLane===check.lane&&w.exercises.some(e=>e.stageRole!=="preparation"&&e.stageRole!=="cooldown"&&(check.focus==="martial arts"?["boxing","kickboxing"].includes(e.category):e.category===(check.focus==="conditioning"?"cardio":check.focus))));
 const workout=eligible[0];
 if(!workout)return result("No matching approved-video program","Review the existing workout library. Flex will not substitute an unrelated video or invent a prescription.");
 return result(workout.title,"Review the movements, equipment and clearance before training. This is a suggestion only; no automatic start or load change.",workout.id);
}
