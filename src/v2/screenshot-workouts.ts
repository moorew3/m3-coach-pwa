import type {V2Exercise,V2Workout} from "./types";
import {exerciseScene} from "./training-scenes";
type Move={key:string;name:string;sets:number;equipment:string[];lower?:boolean;core?:boolean;compound?:boolean;pending?:boolean};
const m=(key:string,name:string,sets:number,equipment:string[],options:Partial<Move>={}):Move=>({key,name,sets,equipment,...options});
const incline=(sets:number)=>m("inclineDumbbellPress","Incline Bench Press (Dumbbell)",sets,["dumbbells","incline bench"],{compound:true});
const squat=(sets:number)=>m("screenshot-barbell-squat","Squat (Barbell)",sets,["barbell","squat rack"],{lower:true,compound:true,pending:true});
const extension=(sets:number)=>m("legExtension","Leg Extension (Machine)",sets,["leg extension machine"],{lower:true,pending:true});
const fly=(sets:number)=>m("screenshot-db-reverse-fly","Reverse Fly (Dumbbell)",sets,["dumbbells"],{pending:true});
const lateral=(sets:number)=>m("screenshot-cable-lateral","Lateral Raise (Cable)",sets,["cable"],{pending:true});
export const SCREENSHOT_SOURCE = [
 {id:"imported-workout-a",title:"Workout A Monday",file:"Screenshot_20261128_141815.jpg",moves:[
  incline(3),m("hammerCurl","Hammer Curl (Dumbbell)",2,["dumbbells"]),
  m("benchPress","Bench Press (Barbell)",3,["barbell","flat bench"],{compound:true}),
  m("screenshot-incline-curl","Incline Curl (Dumbbell)",3,["dumbbells","incline bench"],{pending:true}),fly(3)
 ]},
 {id:"imported-workout-b",title:"Workout B Wednesday",file:"Screenshot_20261128_141829.jpg",moves:[
  squat(3),extension(4),m("screenshot-barbell-rdl","Romanian Deadlift (Barbell)",2,["barbell"],{lower:true,compound:true,pending:true}),
  m("screenshot-captains-chair","Knee Raise (Captain's Chair)",3,["captain's chair"],{core:true,pending:true})
 ]},
 {id:"imported-workout-c",title:"Workout C Friday",file:"Screenshot_20261128_141838.jpg",moves:[
  m("screenshot-barbell-overhead","Overhead Press (Barbell)",3,["barbell"],{compound:true,pending:true}),
  m("screenshot-wide-cable-row","Seated Wide-Grip Row (Cable)",2,["cable","wide-grip attachment"],{compound:true,pending:true}),
  m("screenshot-straight-pushdown","Triceps Pushdown (Cable - Str…)",3,["cable","attachment to verify"],{pending:true}),lateral(3),
  m("screenshot-chin-up","Chin Up",2,["chin-up bar"],{compound:true,pending:true})
 ]},
 {id:"imported-fast-mass-1",title:"1 Fast Mass",file:"Screenshot_20261128_141508.jpg",moves:[
  squat(3),lateral(3),m("screenshot-db-stiff-leg","Stiff Leg Deadlift (Dumbbell)",3,["dumbbells"],{lower:true,compound:true,pending:true}),fly(3),extension(3),
  m("screenshot-lying-leg-curl","Lying Leg Curl (Machine)",3,["lying leg curl machine"],{lower:true,pending:true})
 ]},
 {id:"imported-fast-mass-2",title:"2 Fast Mass",file:"Screenshot_20261128_141515.jpg",moves:[
  m("screenshot-decline-db-press","Decline Bench Press (Dumbbell)",3,["decline bench","dumbbells"],{compound:true,pending:true}),
  m("screenshot-db-pullover","Pullover (Dumbbell)",3,["dumbbell","bench"],{pending:true}),incline(3),
  m("screenshot-incline-db-row","Incline Row (Dumbbell)",3,["incline bench","dumbbells"],{compound:true,pending:true}),
  m("screenshot-db-reverse-curl","Reverse Curl (Dumbbell)",3,["dumbbells"],{pending:true}),
  m("screenshot-db-skullcrusher","Skullcrusher (Dumbbell)",3,["dumbbells","bench"],{pending:true}),
  m("screenshot-cable-face-pull","Face Pull (Cable)",2,["cable"],{pending:true}),
  m("screenshot-plank","Plank",2,["mat"],{core:true,pending:true})
 ]}
] as const;
export const SCREENSHOT_WORKOUTS:V2Workout[]=SCREENSHOT_SOURCE.map(w=>({
 id:w.id,title:w.title,focus:"Original screenshot order and sets. Reps, loads, rest and superset details were not shown; proposed rest is 90 seconds for compound lifts and 60 seconds otherwise. No automatic load increases for direct leg work.",requiresClearance:true,
 exercises:w.moves.map((x:Move):V2Exercise=>({
  id:w.id+"-"+x.key,name:x.name,sets:x.sets,equipment:x.equipment,category:x.core?"core":"strength",
  reps:"Owner-confirmed reps",restSeconds:x.compound?90:60,transitionSeconds:20,
  motionKey:x.key,warmupStyle:x.lower?"none":x.compound?"compound":"small",
  loadClass:x.lower?"lower":x.core?"bodyweight":"upper",limitedLegLoading:!!x.lower,
  cues:[x.lower?"Light resistance only within clinician-permitted movement and range.":"Confirm equipment, setup and prescribed repetitions before starting.","Move with control; stop for pain or loss of balance.","Breathe steadily."],
 }))
}));
export function screenshotWorkout(id:string){return SCREENSHOT_WORKOUTS.find(w=>w.id===id);}
export function screenshotMediaReady(w:V2Workout){return w.exercises.filter(e=>!!exerciseScene(e,"no-cast")).length;}
