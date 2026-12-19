import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { stripTypeScriptTypes } from "node:module";
const importTs = async path => import("data:text/javascript;base64," + Buffer.from(stripTypeScriptTypes(await readFile(path,"utf8"))).toString("base64"));
const {MotionProgressGate}=await importTs("src/v2/motion-progress-gate.ts");
const {ActivePhaseClock}=await importTs("src/v2/active-phase-clock.ts");
const media={currentTime:0,duration:6,readyState:4,paused:false,seeking:false,loop:true,ended:false};
const gate=new MotionProgressGate();
const check=(time,expected,overrides={},visible=true)=>assert.equal(gate.sample({...media,currentTime:time,...overrides},visible),expected);
check(0,false); check(0.2,true); check(0.2,false); check(0.4,true);
check(3,false); check(3.2,true); check(5.9,false); check(0.1,true); // real loop, no playing event
check(0.1,false); check(0.3,true); // frozen timeline, then resumes
check(0.3,false,{paused:true}); check(0.5,false); check(0.7,true);
check(0.7,false,{},false); check(0.9,false); check(1.1,true);
check(1.1,false,{readyState:1}); check(1.3,false); check(1.5,true);
check(4,false,{seeking:true}); check(4.2,false); check(4.4,true); check(2,false);
check(2.2,true); check(2.2,false,{ended:true}); check(NaN,false);
const loopGate=new MotionProgressGate(), clock=new ActivePhaseClock();
let active=false, ticks=0;
for(let i=0;i<=600;i++){
 const now=i*200, time=(i%30)*0.2;
 const moving=loopGate.sample({...media,currentTime:time},true);
 if(moving&&!active){clock.activate("warmup",now);active=true;}
 else if(!moving&&active){clock.hold(now);active=false;}
 if(active&&clock.sample(now))ticks++;
}
assert.ok(ticks>=119, "20 real loop wraps must not stall the clock");
console.log("PASS timeline advance, loop wrap, frozen media, pause, hidden tab, seek, readyState, 20 loop clock regression");
