import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { stripTypeScriptTypes } from "node:module";
// The type-only imports disappear. No packages or paid services needed.
// An explicitly supplied base URL enables read-only testing of the saved branch.
const base = process.env.M3_TEST_BASE_URL;
async function load(path) {
  const source = base ? await fetch(base + "/" + path).then(async r => {
    if (!r.ok) throw Error(path + ": " + r.status);
    return r.text();
  }) : await readFile(path, "utf8");
  return import("data:text/javascript;base64," + Buffer.from(stripTypeScriptTypes(source)).toString("base64"));
}
const { createV2Session, sessionExercise, v2SessionReducer: reduce } = await load("src/v2/session.ts");
const { LOW_IMPACT_CARDIO, LOW_IMPACT_STRENGTH, LOW_IMPACT_CARDIO_DRAFT, isPrivateCardioPreview, lowImpactCardioTimeline } = await load("src/v2/low-impact-program.ts");
const workout = LOW_IMPACT_CARDIO;
assert.equal(workout.exercises.length, 5);
assert.equal(LOW_IMPACT_CARDIO_DRAFT.releaseReady, false);
for (const hostname of ["localhost", "127.0.0.1", "[::1]", "::1"]) {
  assert.equal(isPrivateCardioPreview({hostname,search:"?cardio-preview=1&band-review=1"}),true);
  assert.equal(isPrivateCardioPreview({hostname,search:"?band-review=1"}),false);
}
for (const hostname of ["m3-coach-v2-visual-production.up.railway.app", "localhost.example.com", "127.0.0.1.example.com", "192.168.1.2", ""]) {
  assert.equal(isPrivateCardioPreview({hostname,search:"?cardio-preview=1&band-review=1"}),false);
}
console.log("PASS private cardio query cannot activate unreleased preview on a public or LAN hostname.");
assert.ok(LOW_IMPACT_STRENGTH.every(w => w.exercises.length <= 6));
let s = createV2Session(workout);
s = reduce(s, { type: "start" });
assert.equal(s.phase, "warmup");
assert.equal(s.phaseSecondsLeft, 180);
assert.equal(sessionExercise(s).motionKey, "shoulderMobility");
let workOrder = [], phaseCounts = {}, transitions = 0;
for (let i = 0; i < 1300 && s.running; i++) {
  phaseCounts[s.phase] = (phaseCounts[s.phase] ?? 0) + 1;
  if (s.phase === "work" && s.phaseSecondsLeft === 40) workOrder.push(s.setIndex + ":" + s.exerciseIndex);
  if (s.phase === "transition" && s.phaseSecondsLeft === 20) transitions++;
  if (i === 195) {
    const snapshot = s;
    s = reduce(s, { type: "pause" });
    assert.deepEqual(reduce(s, { type: "tick" }), s);
    s = reduce(s, { type: "start" });
    assert.deepEqual(s, snapshot);
    assert.deepEqual(reduce(s, { type: "complete-set" }), s);
    assert.deepEqual(reduce(s, { type: "next" }), s);
    assert.deepEqual(reduce(s, { type: "select-exercise", exerciseIndex: 4 }), s);
    assert.deepEqual(reduce(s, { type: "set-mode", mode: "manual" }), s);
  }
  if (s.phase === "cooldown") assert.equal(sessionExercise(s).motionKey, "chestMobility");
  s = reduce(s, { type: "tick" });
}
assert.equal(s.phase, "complete");
assert.equal(s.running, false);
assert.equal(s.elapsedSeconds, 1180);
assert.equal(s.completedSetIds.length, 15);
assert.equal(transitions, 14);
assert.deepEqual(phaseCounts, {warmup:180,work:600,transition:280,cooldown:120});
assert.deepEqual(workOrder, Array.from({length:15}, (_,i) => Math.floor(i/5)+":"+i%5));
assert.equal(lowImpactCardioTimeline().reduce((n,i)=>n+i.seconds,0),880);
assert.deepEqual(reduce(s,{type:"start"}),s);
let strength=reduce(createV2Session(LOW_IMPACT_STRENGTH[0]),{type:"start"});
strength=reduce(strength,{type:"complete-set"});
assert.equal(strength.phase,"rest");
assert.equal(strength.phaseSecondsLeft,90);
assert.equal(strength.setIndex,1);
assert.equal(strength.exerciseIndex,0);
console.log("PASS: 19:40 complete session; five movements, 15 work intervals, 14 transitions, guided bookends, pause/resume, no premature completion, no accidental viewpoint or station change, original strength rest preserved.");
console.log(JSON.stringify({phaseCounts,elapsed:s.elapsedSeconds,completed:s.completedSetIds.length,transitions}));
