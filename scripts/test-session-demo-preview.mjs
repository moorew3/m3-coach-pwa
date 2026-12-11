import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import ts from "typescript";
const manifest = JSON.parse(await readFile("src/data/cinematic-preview-manifest.json","utf8"));
const source = (await readFile("src/v2/session-demo-preview.ts","utf8")).replace('import manifest from "@/data/cinematic-preview-manifest.json";', "const manifest = "+JSON.stringify(manifest)+";");
const js = ts.transpileModule(source,{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.ESNext}}).outputText;
const {sessionDemoPreview} = await import("data:text/javascript;base64,"+Buffer.from(js).toString("base64"));
for(const [id,motionKey,slug] of [["lat-pulldown","latPulldown","lat-pull-down"],["wed-lat-pulldown","latPulldown","lat-pull-down"],["seated-row","seatedRow","seated-cable-row"],["back-squat","backSquat","barbell-back-squat"],["leg-press","legPress","leg-press"],["fri-leg-press","legPress","leg-press"]]){
  const x=sessionDemoPreview({id,motionKey});assert.equal(x.slug,slug);assert.equal(x.reviewOnly,true);assert.equal(x.url,"/media/cinematic-preview/"+slug+".mp4");assert.match(x.sha256,/^[a-f0-9]{64}$/);
}
assert.equal(sessionDemoPreview({id:"lat-pulldown",motionKey:"bandPulldown"}),undefined);
assert.equal(sessionDemoPreview({id:"adaptive-seated-row",motionKey:"seatedRow"}),undefined);
assert.equal(sessionDemoPreview({id:"constructor",motionKey:"seatedRow"}),undefined);
assert.equal(sessionDemoPreview(undefined),undefined);
const route=await readFile("src/routes/v2.tsx","utf8");
assert.match(route,/previewExerciseId === exercise\?\.id && !session\.running/);
assert.match(route,/const stageMedia = session\.phase === "rest" && guardClip \? guardClip : selectedDemo;/);
assert.match(route,/disabled=\{session\.running\} aria-expanded=\{previewOpen\}/);
console.log("PASS: six exact candidate matches, review-only gate, pause gate and unmatched variant rejection.");
