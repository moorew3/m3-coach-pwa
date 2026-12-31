import type { SetLog, WorkoutLog } from "./workout-log";
import type { ManualRest } from "./manual-rest";
export type Mode="strength"|"cardio";
export type Entry={reps:string;lbs:string;done:boolean};
export type Draft={id:string;day:string;mode:Mode;minutes:string;entries:Record<string,Entry>;walkMinutes:string;notes:string;rest?:ManualRest};

export type ManualMove = {id:string;name:string;sets:number};
export function manualWorkoutLog(draft:Draft,moves:ManualMove[],expectedSets:number):WorkoutLog {
 if(!/^\d{4}-\d{2}-\d{2}$/.test(draft.day))throw new Error("Choose the workout date.");
 const minutes=Number(draft.minutes);
 if(!Number.isFinite(minutes)||minutes<=0)throw new Error("Enter your actual total session minutes.");
 const sets:SetLog[]=[];
 for(const m of moves)for(let i=0;i<m.sets;i++){
  const key=m.id+":"+i,e=draft.entries[key];
  if(!e?.done)continue;
  const reps=Number(e.reps),lbs=Number(e.lbs);
  if(!e.reps.trim()||!e.lbs.trim()||!Number.isSafeInteger(reps)||reps<=0||!Number.isFinite(lbs)||lbs<0)throw new Error("Enter actual whole reps and nonnegative weight for every checked set.");
  sets.push({key,exerciseId:m.id,exerciseName:m.name,set:i+1,reps,actualLbs:lbs,targetLbs:null,prescribedSeconds:null,cleanForm:null});
 }
 if(draft.mode==="cardio"&&draft.walkMinutes.trim()){
  const walk=Number(draft.walkMinutes);
  if(!Number.isFinite(walk)||walk<=0||walk>minutes)throw new Error("Actual walking minutes must be positive and no greater than total session time.");
  sets.push({key:"treadmill-walk:0",exerciseId:"treadmill-walk",exerciseName:"Treadmill walking · "+walk+" min actual",set:1,reps:null,actualLbs:null,targetLbs:null,prescribedSeconds:1800,cleanForm:null});
 }
 if(!sets.length)throw new Error("Record at least one actually completed set or walk.");
 return {id:draft.id,day:draft.day,title:draft.mode==="strength"?"Manual full-body cycle":"Manual treadmill + optional abs",ended:true,elapsedSeconds:Math.round(minutes*60),expectedSets,sets,corrections:draft.notes.trim()?[{key:sets[0].key,reps:sets[0].reps,actualLbs:sets[0].actualLbs,note:draft.notes.trim().slice(0,500)}]:undefined};
}
