import './ts-test-loader.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
const {applyLightLegRestriction,isDirectLegLoading,workoutsForApp}=await import('../src/v2/unified-workouts.ts');
const {warmupPlanFor,recommendProgression,defaultLoadIncrease}=await import('../src/v2/progression.ts');
const {exerciseScene}=await import('../src/v2/training-scenes.ts');
const move=(key,name,loadClass='upper')=>({id:key,motionKey:key,name,loadClass,category:'strength',sets:3,reps:'8–10',repRange:[8,10],restSeconds:60,cues:['Control'],warmupStyle:'compound'});
const squat=move('squat','Squat','lower'), extension=move('legExtension','Leg Extension','machine'), curl=move('hammerCurl','Hammer Curl'), press=move('inclineDumbbellPress','Incline Dumbbell Press'), jump=move('jumpSquat','Jump Squat','lower');
test('preserve regular upper-body prescriptions, retain light squat and leg extension prescriptions, omit impact',()=>{
 const original={id:'saved-test',title:'test',focus:'test',exercises:[press,squat,extension,curl,jump]};
 const plan=applyLightLegRestriction(original);
 assert.equal(plan.requiresClearance,true);
 assert.deepEqual(plan.exercises.map(e=>e.id),[press.id,squat.id,extension.id,curl.id]);
 assert.equal(plan.exercises[0],press);
 assert.equal(plan.exercises[3],curl);
 assert.equal(plan.exercises[1].limitedLegLoading,true);
 assert.equal(plan.exercises[2].limitedLegLoading,true);
 assert.equal(original.exercises.length,5);
});
test('restricted leg loading never recommends an automatic increase or percentage ramp',()=>{
 for(const e of applyLightLegRestriction({id:'legs',exercises:[squat,extension]}).exercises){
   assert.equal(defaultLoadIncrease(e),0);
   const result=recommendProgression({exercise:e,currentWeight:20,results:Array.from({length:3},()=>({reps:10,cleanForm:true})),previousTopRangeStreak:3});
   assert.equal(result.action,'repeat');assert.equal(result.nextWeight,20);
   assert.ok(warmupPlanFor(e,20).every(s=>s.percent===null&&s.weight===null));
 }
});
test('cast programs are not modified and regular catalog contains incline press and light squat with actual approved footage',()=>{
 const cast={id:'ready-cast-c',exercises:[curl]};
 assert.equal(applyLightLegRestriction(cast),cast);
 const plans=workoutsForApp({savedWorkouts:[],days:{}});
 const push=plans.find(w=>w.id==='ready-no-cast-push');
 assert.equal(push.exercises[1].motionKey,'inclineDumbbellPress');
 assert.ok(exerciseScene(push.exercises[1],'no-cast'));
 assert.ok(plans.flatMap(w=>w.exercises).some(e=>e.limitedLegLoading&&e.motionKey.toLowerCase().includes('squat')));
 assert.equal(isDirectLegLoading(move('legExtension','Leg Extension','machine')),true);
});
