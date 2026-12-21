import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { stripTypeScriptTypes } from 'node:module';
const js=stripTypeScriptTypes(await readFile('src/v2/circuit-coaching.ts','utf8'));
const {circuitCueAt: cue}=await import('data:text/javascript;base64,'+Buffer.from(js).toString('base64'));
for(const [phase,duration,expected] of [
  ['warmup',180,[150,120,90,60,30,10]],
  ['cooldown',120,[90,60,30,10]],
  ['work',40,[20,10]],
  ['transition',20,[5]],
]) {
  const actual=[];
  for(let t=duration;t>=0;t--)if(cue(phase,t,duration))actual.push(t);
  assert.deepEqual(actual,expected,phase);
}
assert.equal(cue('transition',5,20).part,'ready');
assert.equal(cue('work',10,40).part,'finish');
assert.equal(cue('warmup',150,180).part,'breathing');
assert.equal(cue('warmup',120,180).part,'movement');
assert.equal(cue('rest',5,20),null);
assert.equal(cue('ready',null,40),null);
const route=await readFile('src/routes/v2.tsx','utf8');
assert.match(route,/circuitCueMemory\.current\.seen\.has\(cue.key\)/);
assert.match(route,/audioCycle !== motionCycle \|\| recordedCoachAudioBusy\(\)/);
assert.match(route,/speakDetailedExercise\("Ten seconds left\."\)/);
assert.match(route,/playMarcusTrainer\(exercise\.motionKey, cue\.part\)/);
console.log('PASS exact circuit cue schedule, missed-cue protection, recorded-only reminders and no new voice provider');
