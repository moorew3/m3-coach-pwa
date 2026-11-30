import './ts-test-loader.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
const {GYM_EQUIPMENT,equipmentStatus,equipmentNeeds,regularLoadPolicy}=await import('../src/v2/gym-profile.ts');
const {SCREENSHOT_WORKOUTS}=await import('../src/v2/screenshot-workouts.ts');
const {defaultLoadIncrease}=await import('../src/v2/progression.ts');
test('known and future equipment can be confirmed without treating missing inventory as ownership',()=>{
 assert.ok(GYM_EQUIPMENT.some(e=>e.id==='tower-200'));
 assert.ok(GYM_EQUIPMENT.some(e=>e.id==='weider-bench'));
 assert.equal(equipmentStatus(undefined,'barbell'),'unconfirmed');
 assert.equal(equipmentStatus({'custom:rower':'available'},'custom:rower'),'available');
 assert.equal(equipmentStatus({barbell:'invalid'},'barbell'),'unconfirmed');
 const e=SCREENSHOT_WORKOUTS[0].exercises[0];
 const needs=equipmentNeeds(e,{'weider-bench':'available',dumbbells:'unavailable'});
 assert.deepEqual(needs.map(n=>n.status),['unavailable','available']);
});
test('light mode keeps original prescriptions; explicitly cleared mode changes only direct leg loading',()=>{
 const original=SCREENSHOT_WORKOUTS[1];
 assert.equal(regularLoadPolicy(original,'light'),original);
 const next=regularLoadPolicy(original,'clinician-cleared');
 assert.deepEqual(next.exercises.map(e=>[e.id,e.sets,e.reps]),original.exercises.map(e=>[e.id,e.sets,e.reps]));
 for(let i=0;i<3;i++){assert.equal(original.exercises[i].limitedLegLoading,true);assert.equal(next.exercises[i].limitedLegLoading,false);assert.equal(next.exercises[i].warmupStyle,'none');}
 assert.equal(defaultLoadIncrease(original.exercises[0]),0);
 assert.equal(next.exercises[3],original.exercises[3]);
});
test('cast recovery cannot be unlocked by changing regular leg mode',()=>{
 const cast={...SCREENSHOT_WORKOUTS[1],id:'ready-cast-c'};
 assert.equal(regularLoadPolicy(cast,'clinician-cleared'),cast);
});
