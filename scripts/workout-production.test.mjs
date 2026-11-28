import test from "node:test";
import assert from "node:assert/strict";
import {buildProductionPlan} from "../src/v2/workout-production.mjs";
const exercise=(id,sets,exercise="Hammer Curl",equipment="Dumbbell")=>({id,exercise,equipment,source_label:exercise,sets,reps:null,weight:null,rest_seconds:null});
test("full session timeline retains every set and remains blocked",()=>{
 const input={schema:"m3-flex-import-draft-v1",workouts:[[3,2,3,3,3],[3,4,2,3],[3,2,3,3,2]].map((counts,i)=>({id:String(i),name:"Example "+i,exercises:counts.map((sets,j)=>exercise(String(j),sets))}))};
 const plan=buildProductionPlan(input);assert.equal(plan.totals.sets,39);assert.equal(plan.totals.exercises,14);assert.equal(plan.workouts.flatMap(w=>w.timeline).filter(s=>s.kind==="set").length,39);assert.equal(plan.paidGeneration,false);assert.equal(plan.playable,false);assert.deepEqual(plan.source,input);assert.equal(plan.workouts[0].scenes[0].recovery.candidateSceneId,"C02");assert.equal(plan.workouts[0].scenes[0].prescription.status,"needs-prescription");
});
test("unknown equipment blocks media association and cannot enable recovery",()=>{const plan=buildProductionPlan({schema:"m3-flex-import-draft-v1",workouts:[{id:"A",name:"Example",exercises:[{...exercise("1",3,"Triceps Pushdown",null),flags:["equipment_truncated"]}]}]});const s=plan.workouts[0].scenes[0];assert.equal(s.standard.status,"equipment-unresolved");assert.equal(s.standard.candidateMotionKey,null);assert.equal(s.recovery.status,"clinician-review-required");assert.equal(plan.workouts[0].playable,false);});
