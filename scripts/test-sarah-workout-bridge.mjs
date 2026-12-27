import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { stripTypeScriptTypes } from "node:module";
const code = await readFile("src/v2/sarah-workout-bridge.ts", "utf8");
const { installSarahWorkoutBridge, decideSarahCommand:decide, sarahPublicStatus:status, SARAH_WORKOUT_ORIGIN:origin } =
  await import("data:text/javascript;base64,"+Buffer.from(stripTypeScriptTypes(code)).toString("base64"));
const base={hydrated:true,preview:false,allowed:true,visible:true,activated:true,circuit:false,
  mediaReady:true,running:false,phase:"ready",index:0,exerciseCount:5,exercise:"Chest press",program:"Strength",secondsRemaining:null};
assert.equal(status(base).mode,"ready");
assert.equal(status({...base,running:true,phase:"work"}).mode,"running");
assert.equal(status({...base,running:true,phase:"work",circuit:true,mediaReady:false}).mode,"waiting");
assert.equal(status({...base,running:true,phase:"transition"}).mode,"rest");
assert.equal(status({...base,allowed:false}).mode,"safety");
assert.equal(status({...base,phase:"complete"}).mode,"complete");
assert.equal(status({...base,preview:true}).exercise,"Private review");
assert.equal(status(base).actualRepsMeasured,false);
for(const command of ["start","resume","next","pause","stop"])assert.equal(decide({...base,preview:true},command).ok,false);
assert.equal(decide({...base,allowed:false},"start").ok,false);
assert.equal(decide({...base,activated:false},"resume").ok,false);
assert.equal(decide({...base,visible:false},"start").ok,false);
assert.equal(decide({...base,hydrated:false},"start").ok,false);
assert.equal(decide({...base,phase:"complete"},"start").ok,false);
assert.equal(decide(base,"start").action,"start");
assert.equal(decide({...base,running:true,allowed:false,visible:false},"stop").action,"pause");
assert.equal(decide({...base,circuit:true},"next").ok,false);
assert.equal(decide({...base,index:4},"next").ok,false);
assert.equal(decide(base,"next").action,"select-next");
let listener,removed=false;const replies=[],commands=[];
const owner={postMessage:(m,o)=>replies.push({m,o})};
const root={opener:owner,addEventListener:(_,fn)=>{listener=fn},removeEventListener:(_,fn)=>{assert.equal(fn,listener);removed=true}};
const cleanup=installSarahWorkoutBridge(root,{status:()=>status(base),command:async cmd=>{commands.push(cmd);return decide(base,cmd)}});
const send=(overrides={})=>listener({source:owner,origin,data:{type:"sarah-flex-command",version:1,id:"one",command:"start"},...overrides});
await send({origin:"https://other.example"});
await send({source:{}});
await send({data:{type:"sarah-flex-command",version:1,id:"",command:"start"}});
await send({data:{type:"sarah-flex-command",version:1,id:"invalid",command:"set-medical-clearance"}});
assert.equal(replies.length,0);
assert.equal(commands.length,0);
await send({data:{type:"sarah-flex-command",version:1,id:"status",command:"status"}});
assert.equal(replies[0].m.status.mode,"ready");
assert.equal(commands.length,0);
await send();
await send();
assert.deepEqual(commands,["start"]);
assert.equal(replies[1].m.ok,true);
assert.equal(replies[1].o,origin);
assert.equal("action" in replies[1].m,false);
// 24 hours at Sarah's existing eight-second read-only heartbeat cadence.
for(let i=0;i<10800;i++) {
  await send({data:{type:"sarah-flex-command",version:1,id:"status-"+i,command:"status"}});
  assert.equal(replies.at(-1).m.ok,true);
  assert.equal(replies.at(-1).m.status.actualRepsMeasured,false);
}
assert.deepEqual(commands,["start"]);
// A read-only duplicate is harmless; a previous mutation ID must still be
// rejected even if presented as a status or another command after polling.
await send({data:{type:"sarah-flex-command",version:1,id:"status-0",command:"status"}});
assert.equal(replies.at(-1).m.ok,true);
const beforeReplay=replies.length;
await send();
await send({data:{type:"sarah-flex-command",version:1,id:"one",command:"status"}});
await send({data:{type:"sarah-flex-command",version:1,id:"one",command:"next"}});
assert.equal(replies.length,beforeReplay);
assert.deepEqual(commands,["start"]);
await send({data:{type:"sarah-flex-command",version:1,id:"post-heartbeat-stop",command:"stop"}});
assert.equal(replies.at(-1).m.ok,true);
assert.deepEqual(commands,["start","stop"]);
// Keep the bounded replay set for 500 mutation IDs (including attempts).
for(let i=0;i<498;i++)await send({data:{type:"sarah-flex-command",version:1,id:"mutation-"+i,command:"pause"}});
assert.equal(commands.length,500);
await send({data:{type:"sarah-flex-command",version:1,id:"after-limit-status",command:"status"}});
assert.equal(replies.at(-1).m.ok,true);
assert.equal(commands.length,500);
await send({data:{type:"sarah-flex-command",version:1,id:"over-limit",command:"stop"}});
assert.equal(replies.at(-1).m.error,"Reconnect the workout window.");
assert.equal(commands.length,500);
const afterLimitReplay=replies.length;
await send();
assert.equal(replies.length,afterLimitReplay);
assert.equal(commands.length,500);
cleanup();assert.equal(removed,true);
assert.equal(typeof installSarahWorkoutBridge({opener:null},{}),"function");
const route=await readFile("src/routes/v2.tsx","utf8");
assert.match(route,/preview: cardioPreview \|\| isCardioPreviewPage\(\)/);
assert.match(route,/installSarahWorkoutBridge\(window/);
assert.match(route,/dispatch\(\{ type: "select-exercise", exerciseIndex: before.index \+ 1 \}\)/);
assert.match(route,/if \(decision.action === "pause"\) pauseWorkout\(\)/);
console.log("PASS: V2 Sarah bridge origin/window authentication, duplicate IDs, status privacy, start permissions, preview isolation, safe next/stop, 24h synthetic heartbeat and bounded mutation IDs.");
