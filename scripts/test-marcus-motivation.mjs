import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { MARCUS_MOTIVATION, MOTIVATION_TAKE_DURATION, MOTIVATION_URL, motivationAt } from "../src/v2/marcus-motivation.ts";
const bytes = readFileSync("public"+MOTIVATION_URL);
assert.equal(createHash("sha256").update(bytes).digest("hex"),"9692ee0d3d433951850ab2eb3ea045e49d421dde8eeacf6adb98f384b89dfcd8");
assert.equal(MARCUS_MOTIVATION.length,12);
assert.equal(new Set(MARCUS_MOTIVATION.map(x=>x.text)).size,12);
for (const [i,clip] of MARCUS_MOTIVATION.entries()) {
  const [start,end]=clip.segment;
  assert.ok(end>start && end-start<5 && end<=MOTIVATION_TAKE_DURATION);
  if(i) assert.ok(start>=MARCUS_MOTIVATION[i-1].segment[1]);
}
const base={phase:"work",circuit:false,running:true,voiceOn:true,safetyHold:false,busy:false,elapsed:12,remaining:25,ordinal:0,lastSpoken:-1000,totalElapsed:12};
assert.equal(motivationAt(base)?.id,3);
assert.equal(motivationAt({...base,ordinal:1})?.id,4);
assert.equal(motivationAt({...base,phase:"rest"})?.phase,"rest");
assert.equal(motivationAt({...base,phase:"cooldown"})?.phase,"cooldown");
assert.equal(motivationAt({...base,phase:"warmup"})?.phase,"warmup");
for (const override of [{running:false},{voiceOn:false},{safetyHold:true},{busy:true},{remaining:14},{elapsed:3},{elapsed:20},{elapsed:25},{phase:"transition"},{phase:"ready"},{phase:"complete"},{lastSpoken:0},{circuit:true,elapsed:17}]) {
  assert.equal(motivationAt({...base,...override}),null,JSON.stringify(override));
}
assert.ok(motivationAt({...base,totalElapsed:46,elapsed:16,lastSpoken:12}));
console.log("PASS 12 Marcus clips, verified original asset SHA-256, nonoverlapping phrase boundaries, controlled timing, safety/pause/mute/busy/countdown guards and varied phase prompts.");
