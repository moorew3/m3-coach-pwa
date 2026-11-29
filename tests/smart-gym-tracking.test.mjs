// Run with Node 22.18+:
// node --experimental-strip-types --test tests/smart-gym-tracking.test.mjs
import test from "node:test";
import assert from "node:assert/strict";
import { MoveAnalyzer } from "../src/lib/vision/analysis.ts";

function pose(angle, visibility = 1) {
  const lm = Array.from({length: 33}, () => ({x:.5,y:.5,visibility:1}));
  for (const [shoulder, elbow, wrist, x] of [[11,13,15,.3],[12,14,16,.7]]) {
    const rad = angle * Math.PI / 180;
    lm[shoulder] = {x,y:.3,visibility:1};
    lm[elbow] = {x,y:.5,visibility:1};
    lm[wrist] = {x:x+.15*Math.sin(rad),y:.5-.15*Math.cos(rad),visibility};
  }
  return lm;
}
function feed(analyzer, frames) {
  let result;
  let time = 1000;
  for (const frame of frames) {
    result = analyzer.push(typeof frame === "number" ? pose(frame) : frame,time);
    time += 500;
  }
  return result;
}
test("a visible curl counts once", () => {
  assert.equal(feed(new MoveAnalyzer("curl"),[170,120,45,80,170]).reps,1);
});
test("starting mid-rep does not count", () => {
  assert.equal(feed(new MoveAnalyzer("curl"),[45,80,170]).reps,0);
});
test("hidden wrists cannot complete a rep", () => {
  assert.equal(feed(new MoveAnalyzer("curl"),[170,120,45,80,pose(170,.1),170]).reps,0);
});
test("tracking loss discards unfinished motion", () => {
  assert.equal(feed(new MoveAnalyzer("curl"),[170,120,45,null,80,170]).reps,0);
});
test("invalid coordinates cannot produce a rep", () => {
  const bad=pose(80); bad[15].x=NaN;
  assert.equal(feed(new MoveAnalyzer("curl"),[170,120,45,bad,170]).reps,0);
});
test("suspend retains finished reps but discards an unfinished rep", () => {
  const a=new MoveAnalyzer("curl");
  assert.equal(feed(a,[170,120,45,80,170,120,45]).reps,1);
  a.suspend();
  assert.equal(feed(a,[80,170]).reps,1);
});

test("full visible curl is verified on both sides", () => {
  assert.equal(feed(new MoveAnalyzer("curl"),[170,120,45,80,170]).verifiedReps,1);
});
test("partial curl is observed but not verified", () => {
  const result=feed(new MoveAnalyzer("curl"),[170,110,100,120,140,170]);
  assert.equal(result.reps,1);
  assert.equal(result.verifiedReps,0);
});
test("one arm alone cannot verify a bilateral rep", () => {
  const frames=[170,120,45,80,170].map(angle => {
    const p=pose(angle);p[16]=pose(170)[16];return p;
  });
  const result=feed(new MoveAnalyzer("curl"),frames);
  assert.equal(result.reps,1);
  assert.equal(result.verifiedReps,0);
});
