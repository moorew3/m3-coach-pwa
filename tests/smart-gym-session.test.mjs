// Node 22.18+: node --experimental-strip-types --test tests/smart-gym-session.test.mjs
import test from "node:test";
import assert from "node:assert/strict";
import { createV2Session, v2SessionReducer, cameraAutoTarget } from "../src/v2/session.ts";
const curl={id:"curl",name:"Seated dumbbell curl",category:"strength",motionKey:"dumbbellCurl",sets:2,reps:"8–12",restSeconds:60,cues:[]};
const workout={id:"pilot",title:"Pilot",focus:"Curl",exercises:[curl]};
const start=()=>v2SessionReducer(createV2Session(workout),{type:"start"});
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
