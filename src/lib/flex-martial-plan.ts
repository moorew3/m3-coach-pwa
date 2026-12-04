import type { AppState } from "./store";
import type { V2Workout } from "../v2/types";
const STAGES=[
 {title:"Foundation",keys:["boxingStance","guardReset","jab"],goal:"Controlled stance, balance and return to guard."},
 {title:"Straight-punch fundamentals",keys:["cross","jabCross"],goal:"Controlled movement and return to guard."},
 {title:"Movement and coordination",keys:["defensiveReset","boxingCombination"],goal:"Slow, controlled non-contact movement and coordination."},
 {title:"Kickboxing fundamentals",keys:["kneeChamber","frontKick","roundKick"],goal:"Balance and controlled motion; use supervised instruction for unfamiliar techniques."},
] as const;
/** Evidence is completed logged rounds only. No belt rank, form certification or inferred mastery. */
export function flexMartialPlan(state:AppState,workouts:readonly V2Workout[],date:string){
 const byWorkout=new Map(workouts.map(w=>[w.id,w]));
 const days=new Map<string,Set<string>>();
 for(const record of state.v2History??[]){
  if(record.date>date)continue;
  const workout=byWorkout.get(record.workoutId);
  if(!workout)continue;
  for(const entry of record.exercises??[]){
   const drill=workout.exercises.find(e=>e.id===entry.id);
   if(!drill||!["boxing","kickboxing"].includes(drill.category)||!entry.sets.some(s=>s.completed===true))continue;
   const dates=days.get(drill.motionKey)??new Set<string>();dates.add(record.date);days.set(drill.motionKey,dates);
  }
 }
 const stages=STAGES.map(stage=>({...stage,drills:stage.keys.map(key=>({key,practiceDays:days.get(key)?.size??0}))}));
 const index=stages.findIndex(s=>s.drills.some(d=>d.practiceDays<2));
 const current=stages[index<0?stages.length-1:index];
 return {stages,current,allPracticed:index<0,note:"Two logged practice dates per drill are a repetition milestone, not evidence of technical proficiency or readiness to spar. Practice non-contact technique and seek qualified in-person feedback; use a safe space and stop for symptoms."};
}
