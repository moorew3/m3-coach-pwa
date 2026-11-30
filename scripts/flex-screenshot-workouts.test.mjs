import './ts-test-loader.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
const {SCREENSHOT_WORKOUTS,screenshotMediaReady}=await import('../src/v2/screenshot-workouts.ts');
const {exerciseScene,workoutFootageLane,trainingSessionReducer}=await import('../src/v2/training-scenes.ts');
const {createV2Session}=await import('../src/v2/session.ts');
test('all five screenshot workout orders and exact working-set totals',()=>{
 const expected=[
 ['imported-workout-a',[3,2,3,3,3],['Incline Bench Press (Dumbbell)','Hammer Curl (Dumbbell)','Bench Press (Barbell)','Incline Curl (Dumbbell)','Reverse Fly (Dumbbell)']],
 ['imported-workout-b',[3,4,2,3],['Squat (Barbell)','Leg Extension (Machine)','Romanian Deadlift (Barbell)',"Knee Raise (Captain's Chair)"]],
 ['imported-workout-c',[3,2,3,3,2],['Overhead Press (Barbell)','Seated Wide-Grip Row (Cable)','Triceps Pushdown (Cable - Str…)','Lateral Raise (Cable)','Chin Up']],
 ['imported-fast-mass-1',[3,3,3,3,3,3],['Squat (Barbell)','Lateral Raise (Cable)','Stiff Leg Deadlift (Dumbbell)','Reverse Fly (Dumbbell)','Leg Extension (Machine)','Lying Leg Curl (Machine)']],
 ['imported-fast-mass-2',[3,3,3,3,3,3,2,2],['Decline Bench Press (Dumbbell)','Pullover (Dumbbell)','Incline Bench Press (Dumbbell)','Incline Row (Dumbbell)','Reverse Curl (Dumbbell)','Skullcrusher (Dumbbell)','Face Pull (Cable)','Plank']]
 ];
 assert.equal(SCREENSHOT_WORKOUTS.length,5);
 for(const [id,sets,names] of expected){
  const w=SCREENSHOT_WORKOUTS.find(w=>w.id===id);
  assert.deepEqual(w.exercises.map(e=>e.sets),sets);
  assert.deepEqual(w.exercises.map(e=>e.name),names);
  assert.ok(w.exercises.every(e=>e.reps==='Owner-confirmed reps'));
  assert.equal(workoutFootageLane(w.id),'no-cast');
 }
 assert.equal(SCREENSHOT_WORKOUTS.flatMap(w=>w.exercises).length,28);
 assert.equal(SCREENSHOT_WORKOUTS.flatMap(w=>w.exercises).reduce((n,e)=>n+e.sets,0),79);
});
test('no wrong equipment or cast clips; missing exercises stay in source and cannot start or count',()=>{
 for(const w of SCREENSHOT_WORKOUTS){
  for(const [i,e] of w.exercises.entries()){
   assert.equal(exerciseScene(e,'cast'),undefined);
   const available=exerciseScene(e,'no-cast');
   if(!available){
    const s={...createV2Session(w),exerciseIndex:i};
    assert.equal(trainingSessionReducer(s,{type:'start'}).running,false);
    assert.deepEqual(trainingSessionReducer(s,{type:'complete-set'}).completedSetIds,[]);
   }
   if(/Squat|Leg Extension|Deadlift|Lying Leg Curl/.test(e.name))assert.equal(e.limitedLegLoading,true);
  }
 }
 assert.equal(screenshotMediaReady(SCREENSHOT_WORKOUTS[0]),3);
});
