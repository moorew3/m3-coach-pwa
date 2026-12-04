import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {flexSnapshot,flexContextLine,localFlexReply,normalizeFlexProfile} from "../src/lib/flex-intelligence.ts";
const date="2026-11-29";
const base={nutrition:{},targets:{trainingCal:2500,restCal:2200,protein:180},v2History:[]};
test("missing food log never implies no actual food intake",()=>{
 const s=flexSnapshot(base,date);assert.equal(s.nutrition.logged,false);assert.equal(s.nutrition.calorieTarget,null);assert.match(flexContextLine(s),/actual intake unknown/);
});
test("shared context uses actual food totals and completed training",()=>{
 const s=flexSnapshot({...base,nutrition:{[date]:{trainingDay:true,entries:[{cal:400,protein:30,carbs:40,fat:12}]}},v2History:[{date,title:"Boxing",elapsedSeconds:1800}]},date);
 assert.equal(s.todaySessions,1);assert.equal(s.nutrition.protein,30);assert.equal(s.nutrition.calorieTarget,2500);assert.match(flexContextLine(s),/Boxing/);
});
test("future training records excluded",()=>{
 assert.equal(flexSnapshot({...base,v2History:[{date:"2026-12-01",title:"Future",elapsedSeconds:1800}]},date).recent.length,0);
});
test("profile normalization handles old saved state",()=>assert.deepEqual(normalizeFlexProfile(undefined),{goal:"",equipment:"",foodPreferences:""}));
test("nutrition and boxing use one local reply entrypoint",()=>{
 const s=flexSnapshot(base,date);assert.match(localFlexReply("what should I eat",s,"Push"),/no food entries/i);assert.match(localFlexReply("boxing",s,"Push"),/boxing or kickboxing/);
});
test("concerning symptoms take priority over training and meals",()=>{
 assert.match(localFlexReply("chest pain when boxing",flexSnapshot(base,date),"Push"),/Stop the exercise/);
});
test("external conversation and avatar configuration require owner metered authorization",()=>{
 for(const p of ["coach-talk","live-flex-config","flex-speech","live-avatar-token"])assert.match(readFileSync(new URL("../src/routes/api/public/"+p+".ts",import.meta.url),"utf8"),/FLEX_ALLOW_METERED_COACH.*!== "true"/);
});
