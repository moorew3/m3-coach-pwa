import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import ts from "typescript";
const compile=async p=>ts.transpileModule(await readFile(p,"utf8"),{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.ESNext}}).outputText;
const url=s=>"data:text/javascript;base64,"+Buffer.from(s).toString("base64");
const {compactSessions,rotatingSession,trainingWeek}=await import(url(await compile("src/v2/compact-sessions.ts")));
const {V2_WORKOUTS}=await import(url(await compile("src/v2/catalog.ts")));
const {CURRENT_WORKOUT_DAYS}=await import(url(await compile("src/data/recovery/current-workout-integrity-manifest.ts")));
const sources=[...V2_WORKOUTS,...CURRENT_WORKOUT_DAYS.map(d=>({id:"weekly-"+d.day,title:d.title,focus:"",exercises:d.exercises}))];
for(const source of sources){
 const sessions=compactSessions(source);
 assert.ok(sessions.every(w=>w.exercises.length<=6),source.id);
 assert.deepEqual(sessions.flatMap(w=>w.exercises.map(e=>e.id)).sort(),source.exercises.map(e=>e.id).sort());
 assert.ok(sessions.every(w=>w.exercises.every(e=>source.exercises.includes(e))),"Prescriptions remain intact");
 assert.equal(new Set(sessions.map(w=>w.id)).size,sessions.length);
 for(let week=0;week<sessions.length;week++) assert.deepEqual(rotatingSession(source,week),sessions[week]);
}
for(let n=1;n<=50;n++){
 const source={id:"test",title:"test",focus:"",exercises:Array.from({length:n},(_,i)=>({id:(i%2?"wu-":"work-")+i}))};
 const groups=compactSessions(source);
 assert.equal(groups.flatMap(g=>g.exercises).length,n);
 assert.ok(groups.every(g=>g.exercises.length<=6));
 assert.ok(Math.max(...groups.map(g=>g.exercises.length))-Math.min(...groups.map(g=>g.exercises.length))<=1);
}
assert.equal(trainingWeek(new Date("2026-12-14T06:59:59Z"))+1,trainingWeek(new Date("2026-12-14T07:00:00Z")));
console.log("PASS all original and V2 sources capped, every exercise retained, balanced rotations, Mountain Time weekly rollover.");
