import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";
import {stripTypeScriptTypes} from "node:module";
async function moduleUrl(path,replacements={}){
  let source=stripTypeScriptTypes(await readFile(path,"utf8"));
  for(const [from,to] of Object.entries(replacements)) source=source.replaceAll('"'+from+'"','"'+to+'"');
  return "data:text/javascript;base64,"+Buffer.from(source).toString("base64");
}
const manifest=await moduleUrl("src/data/recovery/current-workout-integrity-manifest.ts");
const coaching=await moduleUrl("src/v2/exercise-coaching.ts");
const original=await moduleUrl("src/v2/original-week-workouts.ts",{"@/data/recovery/current-workout-integrity-manifest":manifest,"./exercise-coaching":coaching});
const low=await moduleUrl("src/v2/low-impact-program.ts");
const plan=await moduleUrl("src/v2/balanced-week.ts",{"./original-week-workouts":original,"./low-impact-program":low});
const {BALANCED_WEEK,BALANCED_WEEK_WORKOUTS,balancedDay,LOW_IMPACT_RULE}=await import(plan);
const {LOW_IMPACT_CARDIO_DRAFT,LOW_IMPACT_STRENGTH}=await import(low);
const {ORIGINAL_WEEK_WORKOUTS}=await import(original);
const sources = [...ORIGINAL_WEEK_WORKOUTS,...LOW_IMPACT_STRENGTH].flatMap(w=>w.exercises);
assert.equal(BALANCED_WEEK.length,7);
assert.equal(BALANCED_WEEK.filter(d=>d.day==="Sunday")[0].workoutId,undefined);
assert.equal(Boolean(BALANCED_WEEK[1].workoutId),LOW_IMPACT_CARDIO_DRAFT.releaseReady);
assert.equal(BALANCED_WEEK[1].note.includes("not released"),!LOW_IMPACT_CARDIO_DRAFT.releaseReady);
assert.equal(BALANCED_WEEK.filter(d=>d.workoutId?.startsWith("balanced-week-")).length,5);
assert.equal(new Set(BALANCED_WEEK_WORKOUTS.map(w=>w.id)).size,5);
for(const w of BALANCED_WEEK_WORKOUTS){
  assert.ok(w.exercises.length>0 && w.exercises.length<=6);
  for(const e of w.exercises){
    assert.ok(sources.some(s=>s.id===e.id && s.motionKey===e.motionKey && s.sets>=e.sets));
    assert.ok(e.sets <=2);
    assert.ok(e.cues.includes(LOW_IMPACT_RULE));
    assert.ok(!/jump|run|kick|burpee|back squat/i.test(e.name));
  }
}
assert.equal(balancedDay(new Date("2026-12-28T06:59:00Z")).day,"Sunday");
assert.equal(balancedDay(new Date("2026-12-28T07:00:00Z")).day,"Monday");
console.log("PASS: balanced week day boundaries, no-impact movements, max 6/2 sets, original motion identities, rest and cardio release gate");
