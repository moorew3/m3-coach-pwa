import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { stripTypeScriptTypes } from "node:module";
const source = await readFile("src/v2/active-phase-clock.ts", "utf8");
const { ActivePhaseClock } = await import("data:text/javascript;base64," + Buffer.from(stripTypeScriptTypes(source)).toString("base64"));
const c = new ActivePhaseClock();
c.activate("warmup", 0);
assert.equal(c.sample(600), false);
c.hold(750);
assert.equal(c.sample(7000), false);
c.activate("warmup", 8000);
assert.equal(c.sample(8249), false);
assert.equal(c.sample(8250), true, "fractional time survives a media wait");
assert.equal(c.sample(9000), false);
c.hold(9250);
c.activate("work", 10000);
assert.equal(c.sample(10001), false, "new phase clears old carry");
assert.equal(c.sample(11000), true);
assert.equal(c.sample(61000), true, "large suspended-browser gaps are capped");
assert.equal(c.sample(61001), false, "no catch-up burst");
const loop = new ActivePhaseClock();
let t=0, ticks=0, expected=0;
for(let i=0;i<40;i++){
  loop.activate("loop",t);
  for(let j=0;j<7;j++){t+=100;expected+=100;if(loop.sample(t))ticks++;}
  t+=50;expected+=50;loop.hold(t);
  t+=500;
}
loop.activate("loop",t);
if(loop.sample(t))ticks++;
assert.equal(ticks,Math.floor(expected/1000));
console.log("PASS active-time fractions, media holds, phase reset, suspended-browser cap, 40 buffer cycles");
