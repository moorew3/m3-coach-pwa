// Node 22.18+: node --experimental-strip-types --test tests/smart-gym-session.test.mjs
import test from "node:test";
import assert from "node:assert/strict";
import { createV2Session, v2SessionReducer, cameraAutoTarget } from "../src/v2/session.ts";
const curl={id:"curl",name:"Seated dumbbell curl",category:"strength",motionKey:"dumbbellCurl",sets:2,reps:"8–12",restSeconds:60,cues:[]};
const workout={id:"pilot",title:"Pilot",focus:"Curl",exercises:[curl]};
const start=()=>v2SessionReducer(v2SessionReducer(createV2Session(workout),{type:"confirm-movement",workoutId:"pilot",exerciseIndex:0}),{type:"start"});
const complete={type:"camera-complete",workoutId:"pilot",exerciseIndex:0,setIndex:0,reps:8};
test("range uses disclosed lower bound",()=>assert.equal(cameraAutoTarget(curl),8));
test("timed and unilateral work stay manual",()=>{
  assert.equal(cameraAutoTarget({...curl,seconds:30}),null);
  assert.equal(cameraAutoTarget({...curl,reps:"8 per side"}),null);
  assert.equal(cameraAutoTarget({...curl,name:"Alternating curl"}),null);
});
test("camera completion atomically logs reps and starts rest",()=>{
  const s=v2SessionReducer(start(),complete);
  assert.equal(s.phase,"rest"); assert.equal(s.phaseSecondsLeft,60);
  assert.equal(s.setIndex,1); assert.equal(s.setResults.curl[0].reps,8);
  assert.equal(s.setResults.curl[0].cleanForm,null);
});
test("duplicate camera event is ignored",()=>{
  const s=v2SessionReducer(start(),complete);
  assert.equal(v2SessionReducer(s,complete),s);
});
test("paused session rejects camera completion",()=>{
  const s=v2SessionReducer(start(),{type:"pause"});
  assert.equal(v2SessionReducer(s,complete),s);
});
test("incorrect target and stale workout are rejected",()=>{
  const s=start();
  assert.equal(v2SessionReducer(s,{...complete,reps:7}),s);
  assert.equal(v2SessionReducer(s,{...complete,workoutId:"old"}),s);
});
test("manual rep entry is never overwritten",()=>{
  const s=v2SessionReducer(start(),{type:"set-reps",exerciseId:"curl",setIndex:0,reps:6});
  assert.equal(v2SessionReducer(s,complete),s);
});
test("second set completes workout only after rest",()=>{
  let s=v2SessionReducer(start(),complete);
  for(let i=0;i<60;i++)s=v2SessionReducer(s,{type:"tick"});
  assert.equal(s.phase,"work");
  assert.equal(v2SessionReducer(s,complete),s);
  s=v2SessionReducer(s,{...complete,setIndex:1});
  assert.equal(s.phase,"complete"); assert.equal(s.completedSetIds.length,2);
});

test("unconfirmed movement cannot start by any ordinary start event",()=>{
  const s=createV2Session(workout);
  assert.equal(v2SessionReducer(s,{type:"start"}),s);
  assert.equal(v2SessionReducer(s,{type:"complete-set"}),s);
  assert.equal(v2SessionReducer(s,{type:"next"}),s);
});
test("stale movement confirmation is ignored",()=>{
  const s=createV2Session(workout);
  assert.equal(v2SessionReducer(s,{type:"confirm-movement",workoutId:"old",exerciseIndex:0}),s);
});
test("skip does not log a completed set",()=>{
  const s=v2SessionReducer(createV2Session(workout),{type:"skip-exercise"});
  assert.equal(s.phase,"complete");
  assert.equal(s.completedSetIds.length,0);
});
test("restored sessions require fresh movement confirmation",()=>{
  const s=v2SessionReducer(start(),{type:"restore",session:start()});
  assert.equal(s.running,false);
  assert.equal(s.clearedExerciseIds.length,0);
  assert.equal(v2SessionReducer(s,{type:"start"}),s);
});
test("selecting a movement during a workout pauses for review",()=>{
  const s=v2SessionReducer(start(),{type:"select-exercise",exerciseIndex:0});
  assert.equal(s.running,false);
  assert.equal(s.phase,"ready");
});
test("transition stops before an unconfirmed new movement",()=>{
  const two={...workout,exercises:[{...curl,sets:1},{...curl,id:"other",sets:1}]};
  let s=v2SessionReducer(createV2Session(two),{type:"confirm-movement",workoutId:"pilot",exerciseIndex:0});
  s=v2SessionReducer(s,{type:"start"});
  s=v2SessionReducer(s,{type:"complete-set"});
  for(let i=0;i<8;i++)s=v2SessionReducer(s,{type:"tick"});
  assert.equal(s.exerciseIndex,1); assert.equal(s.phase,"ready"); assert.equal(s.running,false);
  assert.equal(s.completedSetIds.length,1);
});

test("saved adjacent equal-set pair alternates without intra-round rest",()=>{
 const pairWorkout={...workout,exercises:[{...curl,restSeconds:30},{...curl,id:"second",restSeconds:75},{...curl,id:"third"}]};
 let s=createV2Session(pairWorkout);
 s=v2SessionReducer(s,{type:"configure-supersets",pairs:[{a:curl.id,b:"second"}]});
 assert.equal(s.supersetPairs.length,1);
 const confirm=()=>{s=v2SessionReducer(s,{type:"confirm-movement",workoutId:"pilot",exerciseIndex:s.exerciseIndex});s=v2SessionReducer(s,{type:"start"});};
 const tick=(n)=>{for(let i=0;i<n;i++)s=v2SessionReducer(s,{type:"tick"});};
 confirm(); s=v2SessionReducer(s,{type:"complete-set"});
 assert.equal(s.exerciseIndex,1);assert.equal(s.phase,"transition");assert.equal(s.setIndex,0);
 tick(8);assert.equal(s.running,false);confirm();
 s=v2SessionReducer(s,{type:"complete-set"});assert.equal(s.phase,"rest");assert.equal(s.phaseSecondsLeft,75);assert.equal(s.exerciseIndex,0);assert.equal(s.setIndex,1);
 tick(75);assert.equal(s.phase,"work");s=v2SessionReducer(s,{type:"complete-set"});tick(8);
 assert.equal(s.exerciseIndex,1);assert.equal(s.phase,"work");assert.equal(s.setIndex,1);
 s=v2SessionReducer(s,{type:"complete-set"});assert.equal(s.exerciseIndex,2);assert.equal(s.completedSetIds.length,4);
 assert.equal(s.phase,"rest");assert.equal(s.phaseSecondsLeft,75);
 tick(75);assert.equal(s.phase,"ready");assert.equal(s.running,false);
});
test("nonadjacent, unequal or duplicate pairs are rejected",()=>{
 const w={...workout,exercises:[curl,{...curl,id:"b",sets:3},{...curl,id:"c"}]};
 const s=v2SessionReducer(createV2Session(w),{type:"configure-supersets",pairs:[{a:curl.id,b:"c"},{a:curl.id,b:"b"}]});
 assert.equal(s.supersetPairs.length,0);
});
test("skipping a paired round never manufactures results",()=>{
 const w={...workout,exercises:[curl,{...curl,id:"b"},{...curl,id:"c"}]};
 let s=v2SessionReducer(createV2Session(w),{type:"configure-supersets",pairs:[{a:curl.id,b:"b"}]});
 s=v2SessionReducer(s,{type:"skip-exercise"});
 assert.equal(s.exerciseIndex,2);assert.equal(s.completedSetIds.length,0);assert.equal(s.running,false);
});

test("full-body profile reviews whole plan once and continues to standing exercise",()=>{
 const w={...workout,exercises:[{...curl,sets:1},{...curl,id:"squat",name:"Standing squat",motionKey:"squat",sets:1}]};
 let s=createV2Session(w);
 assert.equal(s.trainingProfile,"general");
 s=v2SessionReducer(s,{type:"confirm-plan",workoutId:"pilot"});
 s=v2SessionReducer(s,{type:"start"});
 s=v2SessionReducer(s,{type:"complete-set"});
 for(let i=0;i<8;i++)s=v2SessionReducer(s,{type:"tick"});
 assert.equal(s.exerciseIndex,1);assert.equal(s.phase,"work");assert.equal(s.running,true);
});
test("switching to recovery review invalidates plan confirmation",()=>{
 let s=v2SessionReducer(createV2Session(workout),{type:"confirm-plan",workoutId:"pilot"});
 s=v2SessionReducer(s,{type:"set-training-profile",profile:"recovery"});
 assert.equal(s.trainingProfile,"recovery");assert.equal(s.planConfirmed,false);
 assert.equal(v2SessionReducer(s,{type:"start"}),s);
 assert.equal(v2SessionReducer(s,{type:"confirm-plan",workoutId:"pilot"}),s);
});
test("training profile cannot be changed mid-set",()=>{
 const s=start();assert.equal(v2SessionReducer(s,{type:"set-training-profile",profile:"recovery"}),s);
});
test("restored general plan requires a fresh review",()=>{
 const s=v2SessionReducer(createV2Session(workout),{type:"confirm-plan",workoutId:"pilot"});
 const restored=v2SessionReducer(s,{type:"restore",session:s});
 assert.equal(restored.trainingProfile,"general");assert.equal(restored.planConfirmed,false);
 assert.equal(v2SessionReducer(restored,{type:"start"}),restored);
});
test("standing bilateral curls are also eligible for the curl pilot",()=>{
 assert.equal(cameraAutoTarget({...curl,name:"Standing dumbbell curl"}),8);
});
