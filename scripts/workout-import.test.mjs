import test from "node:test";
import assert from "node:assert/strict";
import { validateImport, mediaCandidateKey } from "../src/v2/workout-import.mjs";
function fixture(){return {schema:"m3-flex-import-draft-v1",workouts:[[3,2,3,3,3],[3,4,2,3],[3,2,3,3,2]].map((counts,i)=>({id:String(i),name:"Example "+i,exercises:counts.map((sets,j)=>({id:String(j),exercise:"Example",source_label:"Example",sets,reps:null,weight:null,rest_seconds:null}))}))};}
test("preserves all original sets and source nulls without authorizing playback",()=>{const x=fixture(),r=validateImport(x);assert.equal(r.workouts,3);assert.equal(r.exercises,14);assert.equal(r.sets,39);assert.deepEqual(r.source,x);assert.equal(r.playable,false);assert.equal(r.paidGeneration,false);});
test("reject duplicate workouts, invalid sets, missing source fields and wrong schema",()=>{for(const mutate of [x=>x.workouts.push(x.workouts[0]),x=>x.workouts[0].exercises[0].sets=-1,x=>delete x.workouts[0].exercises[0].reps,x=>x.schema="wrong"]){const x=fixture();mutate(x);assert.throws(()=>validateImport(x));}});
test("never trust imported release or provider flags",()=>{const r=validateImport({...fixture(),playable:true,paidGeneration:true,approved:true});assert.equal(r.playable,false);assert.equal(r.paidGeneration,false);});
test("no generic cable substitution",()=>{assert.equal(mediaCandidateKey({exercise:"Lateral Raise",equipment:"Cable"}),null);assert.equal(mediaCandidateKey({exercise:"Hammer Curl",equipment:"Dumbbell"}),"hammerCurl");});
