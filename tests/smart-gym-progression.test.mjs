import test from "node:test";
import assert from "node:assert/strict";
import { previousCleanStreak, recommendProgression } from "../src/v2/progression.ts";
const exercise={id:"curl",name:"Curl",category:"strength",motionKey:"dumbbellCurl",sets:2,reps:"8–12",repRange:[8,12],restSeconds:60,cues:[],loadClass:"upper"};
const sets=[{reps:12,cleanForm:true},{reps:12,cleanForm:true}];
const entry=(date,weight=20,values=sets)=>({date,workoutId:"test",title:"Test",elapsedSeconds:60,exercises:[{id:"curl",name:"Curl",weight,sets:values}]});
test("completed previous same-load workout enables second-session progression",()=>{
  const streak=previousCleanStreak([entry("2026-11-25")],exercise,20,"2026-11-29");
  assert.equal(streak,1);
  assert.equal(recommendProgression({exercise,currentWeight:20,results:sets,previousTopRangeStreak:streak}).action,"increase");
});
test("same day does not count twice",()=>assert.equal(previousCleanStreak([entry("2026-11-29")],exercise,20,"2026-11-29"),0));
test("different load resets streak",()=>assert.equal(previousCleanStreak([entry("2026-11-25",15)],exercise,20,"2026-11-29"),0));
test("unknown form does not qualify",()=>assert.equal(previousCleanStreak([entry("2026-11-25",20,[{reps:12,cleanForm:null},sets[1]])],exercise,20,"2026-11-29"),0));
test("a more recent missed target resets older success",()=>assert.equal(previousCleanStreak([entry("2026-11-20"),entry("2026-11-25",20,[{reps:7,cleanForm:true},sets[1]])],exercise,20,"2026-11-29"),0));
