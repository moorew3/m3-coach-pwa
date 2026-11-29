import test from "node:test";
import assert from "node:assert/strict";
import { v2PatternFor } from "../src/lib/vision/patterns.ts";
test("standing lower-body motions select leg geometry",()=>{
 assert.equal(v2PatternFor("squat"),"squat");
 assert.equal(v2PatternFor("reverseLunge"),"lunge");
});
test("standing or seated arm patterns select identical joint geometry",()=>{
 assert.equal(v2PatternFor("dumbbellCurl"),"curl");
 assert.equal(v2PatternFor("hammerCurl"),"curl");
 assert.equal(v2PatternFor("seatedRow"),"row");
});
test("bench pressing selects upper-body geometry",()=>{
 assert.equal(v2PatternFor("benchPress"),"press");
 assert.equal(v2PatternFor("inclineDumbbellPress"),"press");
});
test("unsupported compound or leg-curl patterns do not masquerade as arm reps",()=>{
 for (const id of ["hamstringCurl","legCurl","squatToCurl","stepAltCurl","stepShoulderPress","reverseStepRow","legPress","unknown","constructor"]) assert.equal(v2PatternFor(id),null);
});
