import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";
import {stripTypeScriptTypes} from "node:module";

const source = await readFile("src/v2/local-coach.ts","utf8");
const {localCoachReply: reply, readLocalNutrition: read} = await import(
  "data:text/javascript;base64," + Buffer.from(stripTypeScriptTypes(source)).toString("base64")
);
const date = "2026-12-26";
const fixture = {
  days: {1: {sensitive: "unchanged"}},
  nutrition: {
    "2026-12-25": {entries: [{cal: 999, protein: 999, carbs: 999, fat: 999}], water: 9},
    [date]: {
      entries: [{cal: 250, protein: 20, carbs: 30, fat: 5},{cal: 450, protein: 25, carbs: 42, fat: 10}],
      water: 3,
      bodyweight: "not part of coach context",
    },
  },
};
const raw = JSON.stringify(fixture);
const saved = new Map([["arm-growth-tracker:v1",raw]]);
let reads = 0;
const storage = {getItem(key) { reads++; return saved.get(key)??null; }, setItem() { throw new Error("No writes permitted"); }};
const nutrition = read(storage,date);
assert.deepEqual(nutrition,{food:{calories:700,protein:45,carbs:72,fat:15},water:3});
assert.equal(reads,1);
assert.equal(saved.get("arm-growth-tracker:v1"),raw);
assert.deepEqual(read(storage,"2026-12-27"),{food:null,water:null});
assert.deepEqual(read({getItem:()=>null},date),{food:null,water:null});
assert.equal(read({getItem:()=>"{bad"},date),undefined);
assert.equal(read({getItem:()=>{throw new Error("blocked");}},date),undefined);
const invalid = structuredClone(fixture); invalid.nutrition[date].entries[0].protein = -10;
assert.deepEqual(read({getItem:()=>JSON.stringify(invalid)},date),{food:null,water:3});
const waterOnly = structuredClone(fixture); waterOnly.nutrition[date].entries = []; waterOnly.nutrition[date].water = 0;
assert.deepEqual(read({getItem:()=>JSON.stringify(waterOnly)},date),{food:null,water:null});

const strength = {exercise:"Cable row",category:"strength",setNumber:2,totalSets:3,weight:"80",target:"10",nutrition,restSeconds:60,
  previousSet:{day:"2026-12-24",set:2,reps:10,actualLbs:65}};
assert.match(reply("What is my protein target?",strength),/No readable saved protein target/);
assert.doesNotMatch(reply("What is my protein target?",strength),/45 g protein/);
const withTargets = {...structuredClone(fixture),targets:{trainingCal:2400,restCal:2200,protein:180,carbs:240,fat:70,water:8}};
const goalStorage = {getItem:()=>JSON.stringify(withTargets)};
const goalContext = {...strength,nutrition:read(goalStorage,date)};
assert.match(reply("What is my protein target?",goalContext),/Saved protein target: 180 g/);
assert.doesNotMatch(reply("What is my protein target?",goalContext),/45 g protein/);
assert.match(reply("How much protein have I logged?",goalContext),/45 g protein/);
assert.match(reply("What is my fat goal?",goalContext),/Saved fat target: 70 g/);
assert.match(reply("What is my water target?",goalContext),/Saved water target: 8 cups/);
assert.match(reply("What is my calorie target?",goalContext),/training-day calorie target: 2400 calories.*rest-day calorie target: 2200 calories/);
assert.match(reply("What is my calorie target on a rest day?",goalContext),/rest-day calorie target: 2200 calories/);
assert.doesNotMatch(reply("What is my calorie target on a rest day?",goalContext),/2400/);
assert.match(reply("What is my protein target yesterday?",goalContext),/select the saved date/);
assert.match(reply("What is my nutrition goal?",{...goalContext,nutrition:read(goalStorage,"2026-12-27")}),/180 g/);
withTargets.nutrition[date].trainingDay=false;
assert.equal(read(goalStorage,date).trainingDay,false);
assert.match(reply("What is my calorie target?",{...goalContext,nutrition:read(goalStorage,date)}),/rest-day calorie target: 2200 calories/);
withTargets.targets.protein=-1;
assert.equal(read(goalStorage,date).targets.protein,undefined);
const restrictedStrength={...goalContext,movementAllowed:false,cues:["Drive elbows back."],dialogue:["Flex: Drive elbows back."],camera:{active:true,confidence:1,cue:"Lift higher."}};
for(const question of ["How do I do this?","How many reps?","What weight should I use?","How does my form look?","Repeat","Why?","Give me encouragement to lift heavier"]){
  const answer=reply(question,restrictedStrength);
  assert.match(answer,/do not allow this workout to start/);
  assert.doesNotMatch(answer,/Drive elbows back|Lift higher|80 pounds/);
}
assert.match(reply("Encourage me",restrictedStrength),/recover|rest/i);
assert.match(reply("How much protein have I logged?",restrictedStrength),/45 g protein/);
assert.match(reply("What was my previous actual load?",restrictedStrength),/65 lb actual load/);
assert.match(reply("How many calories did I eat?",strength),/700 calories/);
assert.match(reply("How much water did I drink?",strength),/3 cups/);
assert.doesNotMatch(reply("How much water did I drink?",strength),/80 pounds/);
assert.match(reply("How many calories should I eat?",{}),/cannot read/);
assert.match(reply("Nutrition update",{nutrition:{food:null,water:null}}),/does not mean you haven't eaten/);
assert.doesNotMatch(reply("Nutrition update",{nutrition:{food:null,water:null}}),/0 calories|0 g protein/);
assert.match(reply("What weight did I use last time?",strength),/65 lb actual load/);
assert.doesNotMatch(reply("What weight did I use last time?",strength),/80 pounds/);
assert.match(reply("What weight did I use last time?",{...strength,previousSet:{...strength.previousSet,actualLbs:null}}),/No comparable/);
assert.match(reply("How many reps?",strength),/Set 2 of 3/);
assert.match(reply("Is this weight too heavy?",strength),/manageable load/);
assert.match(reply("How long is the rest?",{...strength,phase:"rest",remainingSeconds:13}),/13 seconds of rest/);
assert.match(reply("Can I do MMA?",strength),/not a boxing or kickboxing drill/);
const combat = {exercise:"Seated shadowboxing",category:"boxing",setNumber:2,totalSets:4,prescribedSeconds:30,remainingSeconds:17,
  phase:"work",movementAllowed:true,cues:["Keep the motion controlled."]};
assert.match(reply("How many rounds?",combat),/round 2 of 4, 30 seconds per work interval/);
assert.match(reply("How many rounds?",combat),/17 seconds remain/);
assert.match(reply("How much time left?",combat),/17 seconds remain in the current work interval/);
assert.match(reply("How many rounds?",{...combat,phase:"rest",remainingSeconds:12}),/12 seconds remain in rest/);
assert.match(reply("How many rounds?",{...combat,movementAllowed:false}),/do not allow this workout to start/);
assert.doesNotMatch(reply("How many rounds?",{...combat,movementAllowed:false}),/Keep the motion controlled/);
assert.match(reply("Explain kickboxing rounds",{...combat,category:"kickboxing"}),/round 2 of 4/);
assert.match(reply("I feel chest pain during this round",combat),/seek emergency medical help/);
assert.match(reply("I am dizzy but what should I eat?",{...combat,nutrition}),/Stop the movement/);
assert.match(reply("Repeat",{dialogue:["Flex: Your earlier answer."]}),/need the original question/);
assert.match(reply("How does my form look?",strength),/cannot reliably see/);
assert.match(reply("What is next?",{next:"Chest press"}),/Next is Chest press/);
assert.match(reply("Encourage me",strength),/safe|controlled|progress|rest/i);


// Camera answers are evidence, never targets or technique certification.
const visible = {...strength, phase:"work",camera:{active:true,confidence:0.9,reps:4,kind:"reps",cue:"Keep your elbows steadier."}};
assert.match(reply("How many reps did I do?",visible),/4 observed reps/);
assert.doesNotMatch(reply("How many reps did I do?",visible),/Cable row: 10/);
assert.match(reply("How many reps?",visible),/Cable row: 10/);
assert.match(reply("How many reps did I log?",{...visible,reps:"6"}),/6 recorded reps/);
assert.match(reply("How many reps did I log?",visible),/No recorded rep count/);
assert.match(reply("How many reps have I done?",{...visible,camera:{active:false}}),/cannot reliably count/);
assert.match(reply("How many reps did I do?",{...visible,camera:{...visible.camera,reps:0}}),/0 observed reps/);
assert.match(reply("How many punches did I throw?",visible),/cannot reliably count/);
assert.match(reply("How does my form look?",visible),/tracking system reports: Keep your elbows steadier/);
assert.match(reply("How does my form look?",{...visible,camera:{...visible.camera,cue:null}}),/does not verify correct form/);
assert.match(reply("How does my jab look?",{...combat,camera:{active:true,confidence:.9,kind:"punches",reps:3,cue:"Return to guard."}}),/tracking system reports: Return to guard/);
assert.match(reply("How many kicks did I do?",{...combat,camera:{active:true,confidence:.9,kind:"kicks",reps:2,cue:null}}),/2 observed kicks/);
assert.match(reply("How many punches did I throw?",{...combat,camera:{active:true,confidence:.4,kind:"punches",reps:30}}),/cannot reliably count/);
assert.match(reply("How many reps did I do?",{...visible,movementAllowed:false}),/do not allow this workout to start/);

const evidenceSource = await readFile("src/v2/camera-evidence.ts","utf8");
const {currentCameraEvidence, freshCameraFrame}=await import("data:text/javascript;base64,"+Buffer.from(stripTypeScriptTypes(evidenceSource)).toString("base64"));
const frame = {frameId:42,frameAt:1000,live:true,calibrated:true};
const observation = {key:"run:row:1",frameId:42,kind:"reps",confidence:.85,count:4,cue:"Keep your elbows steadier."};
const check = (obs=observation,key=observation.key,f=frame,allowed=true,now=1100)=>currentCameraEvidence(obs,key,f,allowed,now);
assert.deepEqual(check(),observation);
for (const f of [{...frame,frameId:43},{...frame,frameAt:null},{...frame,live:false},{...frame,calibrated:false}]) assert.equal(check(observation,observation.key,f),null);
assert.equal(check(observation,"run:row:2"),null);
assert.equal(check(observation,observation.key,frame,false),null);
assert.equal(check(observation,observation.key,frame,true,2201),null);
assert.equal(check(observation,observation.key,frame,true,999),null);
assert.equal(check({...observation,confidence:NaN}),null);
assert.equal(check({...observation,confidence:0.64}),null);
assert.equal(check({...observation,count:-1}),null);
assert.equal(check({...observation,count:1.5}),null);
assert.equal(freshCameraFrame(frame,2200),true);

const analyzerSource = await readFile("src/lib/vision/analysis.ts","utf8");
const {MoveAnalyzer}=await import("data:text/javascript;base64,"+Buffer.from(stripTypeScriptTypes(analyzerSource)).toString("base64"));
const curl = (degrees,hide=false) => {
  const lm=Array.from({length:33},()=>({x:.5,y:.5,visibility:1}));
  const radians=degrees*Math.PI/180;
  for (const [shoulder,elbow,wrist,x] of [[11,13,15,.4],[12,14,16,.6]]) {
    lm[shoulder]={x,y:.3,visibility:1};
    lm[elbow]={x,y:.5,visibility:1};
    lm[wrist]={x:x+.15*Math.sin(radians),y:.5-.15*Math.cos(radians),visibility:hide&&wrist===15?.1:1};
  }
  return lm;
};
const analyze = new MoveAnalyzer("curl");
let t=100000;
const sample=(angle,hidden=false)=>analyze.push(curl(angle,hidden),t+=250);
sample(175);sample(120);sample(50);sample(90);
assert.equal(sample(175).reps,1,"fully observed curl counted");
sample(120);sample(50);sample(90,true);
assert.equal(sample(175).reps,1,"occluded return must not finish a rep");
sample(120,true);sample(50,true);sample(90,true);assert.equal(sample(175,true).reps,1,"hidden wrist must not count reps");
sample(50);sample(90);assert.equal(sample(175).reps,1,"reacquisition mid-rep cannot finish it");
sample(120);sample(50);sample(90);assert.equal(sample(175).reps,2,"fully observed next rep counts");
assert.equal(analyze.push(null,t+250).confidence,0);
console.log("PASS active camera evidence: fresh exact interval/frame, stop, stale, calibration, permission and confidence gates; distinct observed/recorded/target counts; complete visible cycles only.");

// Explicit time/load paraphrases must select the correct recorded context;
// a missing fact cannot be converted into a fabricated zero or a target.
const timed = {...strength, phase:"work", remainingSeconds:27,next:"Chest press"};
assert.match(reply("How much time is left for rest?",timed),/programmed rest is 60 seconds/);
assert.match(reply("How long is my rest after this?",timed),/programmed rest is 60 seconds/);
assert.match(reply("What was my previous actual load?",timed),/65 lb actual load/);
assert.match(reply("How much did I lift before?",timed),/65 lb actual load/);
assert.match(reply("How much am I lifting?",timed),/logged target is 80 pounds/);
assert.match(reply("How much time until the next exercise?",timed),/cannot determine the total time/);
assert.match(reply("How much time left for rest?",{...timed,restSeconds:undefined}),/cannot read the programmed rest duration/);
assert.match(reply("How much time left for rest?",{...timed,restSeconds:0}),/programmed rest is 0 seconds/);
assert.match(reply("How much time remains?",timed),/27 seconds remain in the current work interval/);
assert.match(reply("Rest?",{...timed,restSeconds:undefined}),/cannot read the programmed rest duration/);
assert.match(reply("What was my previous actual load?",{...timed,previousSet:{...strength.previousSet,actualLbs:NaN}}),/No comparable previous recorded reps and actual load/);

// Structural check on the actual canonical V2 source: read-only context must
// be supplied after the existing symptom-hold branch, with no new write path.
const route=await readFile("src/routes/v2.tsx","utf8");
const handler=route.slice(route.indexOf("setConversationHandler((phrase)"),route.indexOf("const toggleVoice"));
const contextBuilder=route.slice(route.indexOf("const readContext = (): LocalCoachContext"),route.indexOf("setConversationHandler((phrase)"));
assert.ok(handler.indexOf("if (safetyConcern(phrase))") < handler.indexOf("const context = readContext()"));
assert.ok(handler.indexOf("if (safetyConcern(phrase))") < handler.indexOf("questionResolver.answer"));
assert.match(contextBuilder,/readLocalNutrition\(window.localStorage\)/);
assert.match(contextBuilder,/category: exercise\?\.category/);
assert.match(contextBuilder,/prescribedSeconds: exercise\?\.seconds/);
assert.match(contextBuilder,/movementAllowed: presetAllowed\(\)/);
assert.match(contextBuilder,/const observed = readCameraEvidence\(\)/);
assert.match(route,/trackingKey=\{cameraTrackingKey\}/);
const completeSetHandler=route.slice(route.indexOf('case "completeSet":'),route.indexOf('case "next":'));
assert.doesNotMatch(completeSetHandler,/set-reps|metricsSnapshot/);
const cameraSource=await readFile("src/lib/vision/camera.ts","utf8");
const cameraUi=await readFile("src/v2/training-camera.tsx","utf8");
assert.match(cameraSource,/el.currentTime !== lastPoseVideoTime/);
assert.match(cameraSource,/poseFrameAt: null/);
assert.match(cameraUi,/cam.poseFrameId <= lastFrame.current/);
assert.match(cameraUi,/setPattern\(tracking \? pattern : null\)/);
assert.match(cameraUi,/currentCameraEvidence\(evidence, trackingKey, cameraFrameSnapshot\(\), activeWork, performance.now\(\)\)/);
assert.match(contextBuilder,/historyReadable && lastStrength && lastSet/);
assert.match(handler,/if \(safetyHoldRef.current\) return;/);
assert.match(handler,/marcusQuestionPart\(phrase\)/);
assert.match(handler,/if \(part && active\(\) && presetAllowed\(\) && !safetyHoldRef.current/);
assert.match(route,/replyRecording && presetAllowed\(\) &&/);
assert.equal(saved.get("arm-growth-tracker:v1"),raw);
console.log("PASS: 35+ assertions covering nutrition data/invalid or absent logs, safe read-only context, actual prior strength, precise MMA timers, permission and symptom holds, existing coaching intents, and route wiring.");

// Separate the reviewed food/water evidence from partial and missing days.
const nutritionReviewSource=await readFile("src/lib/nutrition-coach.ts","utf8");
const {nutritionCoachSnapshot:snapshot,reviewFood,invalidateNutritionReviews,previousNutritionDates,validNutritionDate,foodLogReviewed,waterLogReviewed}=await import("data:text/javascript;base64,"+Buffer.from(stripTypeScriptTypes(nutritionReviewSource)).toString("base64"));
const day=(patch={})=>({entries:[],water:0,bodyweight:"",trainingDay:true,...patch});
const entry=(patch={})=>({id:"food",name:"Synthetic food",cal:1200,protein:80,carbs:100,fat:40,...patch});
const asOf="2026-12-27";
const reviewState={targets:{trainingCal:2400,restCal:2200,protein:180,carbs:240,fat:70,water:8},settings:{units:"lb"},nutrition:{
  [asOf]:day({entries:[entry({cal:1,protein:1})],foodReviewed:true,waterReviewed:true,water:1}),
  "2026-12-26":day({bodyweight:"200"}),
  "2026-12-25":day({water:4,waterReviewed:true}),
  "2026-12-24":day({entries:[entry({unknownMacros:true})],foodReviewed:true}),
  "2026-12-23":day({entries:[entry()],foodReviewed:true}),
  "2026-12-22":day({entries:[entry()],foodReviewed:true}),
  "2026-12-20":day({entries:[entry()],foodReviewed:false}),
  "2026-12-19":day({entries:[entry()],foodReviewed:true,waterReviewed:true,water:1}),
  "2026-12-28":day({entries:[entry()],foodReviewed:true}),
}};
const original=JSON.stringify(reviewState);
const partial=snapshot(reviewState,asOf);
assert.equal(partial.recent.foodReviewedDays,2);
assert.equal(partial.recent.waterReviewedDays,1);
assert.equal(partial.recent.avgCaloriePct,.5);
assert.equal(partial.recent.avgWaterPct,.5);
assert.equal(partial.concern,false);
assert.equal(JSON.stringify(reviewState),original);
const reviewed={...reviewState,nutrition:{...reviewState.nutrition,"2026-12-20":day({entries:[entry()],foodReviewed:true})}};
const complete=snapshot(reviewed,asOf);
assert.equal(complete.recent.foodReviewedDays,3);
assert.equal(complete.concern,true);
assert.match(complete.headline,/Reviewed food logs/);
assert.doesNotMatch(complete.detail,/you are undernourished|you are dehydrated/i);
assert.equal(snapshot({...reviewed,targets:{...reviewed.targets,trainingCal:0,protein:0}},asOf).concern,false);
assert.equal(foodLogReviewed(day({foodReviewed:true,entries:[]})),false);
assert.equal(foodLogReviewed(day({foodReviewed:true,entries:[entry({cal:0})]})),false);
assert.equal(foodLogReviewed(day({foodReviewed:true,entries:[entry({protein:-1})]})),false);
assert.equal(waterLogReviewed(day({waterReviewed:true,water:0})),false);
assert.equal(reviewFood(day({entries:[entry({unknownMacros:true})]})).canReview,false);
const previous=day({entries:[entry()],foodReviewed:true,waterReviewed:true,water:8});
assert.equal(invalidateNutritionReviews(previous,{...previous,water:7}).waterReviewed,false);
assert.equal(invalidateNutritionReviews(previous,{...previous,water:7}).foodReviewed,true);
assert.equal(invalidateNutritionReviews(previous,{...previous,entries:[...previous.entries,entry()]}).foodReviewed,false);
assert.equal(invalidateNutritionReviews(previous,{...previous,entries:[...previous.entries,entry()]}).waterReviewed,true);
assert.equal(invalidateNutritionReviews(previous,{...previous,bodyweight:"190"}).foodReviewed,true);
assert.equal(invalidateNutritionReviews(previous,{...previous,foodReviewed:false}).foodReviewed,false);
assert.deepEqual(previousNutritionDates("2027-01-02",3),["2027-01-01","2026-12-31","2026-12-30"]);
assert.equal(validNutritionDate("2026-02-30"),false);
assert.deepEqual(previousNutritionDates("invalid"),[]);
const missing=structuredClone(fixture);missing.nutrition[date].entries[0].unknownMacros=true;
const incomplete=read({getItem:()=>JSON.stringify(missing)},date);
assert.deepEqual(incomplete,{food:null,water:3,foodIncomplete:true});
assert.match(reply("Nutrition update",{nutrition:incomplete}),/missing for today/);
assert.match(reply("How many calories did I eat yesterday?",strength),/select the saved date/);
assert.doesNotMatch(reply("How many calories did I eat yesterday?",strength),/700 calories/);
console.log("PASS nutrition review: actual calendar window, no today/old/future or partial logs in reviewed patterns, independent food and water, invalid and unknown entries, changed-log invalidation, no false historic reply and no storage mutations.");

// Single-skill lessons must reuse the exact original catalogue and approved
// moving media. No extra prescriptions, fabricated drills, or voice-triggered
// starts. The existing movement permission gate remains authoritative.
const moduleUrl=async (path,replacements={})=>{
  let text=await readFile(path,"utf8");
  for (const [from,to] of Object.entries(replacements)) text=text.replace(from,to);
  return "data:text/javascript;base64,"+Buffer.from(stripTypeScriptTypes(text)).toString("base64");
};
const catalogUrl=await moduleUrl("src/v2/catalog.ts");
const {V2_WORKOUTS}=await import(catalogUrl);
const identityUrl=await moduleUrl("src/data/coach-identity.ts",{'"./movement-cycle-review"':JSON.stringify(await moduleUrl("src/data/movement-cycle-review.ts"))});
const {approvedCoachMedia}=await import(await moduleUrl("src/v2/approved-coach-media.ts",{'"@/data/coach-identity"':JSON.stringify(identityUrl)}));
const {COMBAT_LESSON_GROUPS,COMBAT_STUDY_PREFIX,combatStudyExercise,buildCombatStudy,restoreCombatStudy,combatStudyRequest}=await import(await moduleUrl("src/v2/combat-study.ts",{'"./catalog"':JSON.stringify(catalogUrl)}));
const originalCombat=V2_WORKOUTS.find(w=>w.id==="boxing-kickboxing");
const unchangedCombat=JSON.stringify(originalCombat);
const drillIds=COMBAT_LESSON_GROUPS.flatMap(g=>[...g.ids]);
assert.equal(drillIds.length,10);
assert.equal(new Set(drillIds).size,10);
assert.deepEqual([...drillIds].sort(),originalCombat.exercises.map(e=>e.id).sort());
for (const id of drillIds) {
  const exercise=combatStudyExercise(id);
  assert.deepEqual(exercise,originalCombat.exercises.find(e=>e.id===id));
  const lesson=buildCombatStudy(id,e=>Boolean(approvedCoachMedia(e)));
  if (approvedCoachMedia(exercise)) {
    assert.ok(lesson,id);
    assert.equal(lesson.exercises.length,1);
    assert.deepEqual(lesson.exercises[0],exercise);
    assert.deepEqual(restoreCombatStudy(lesson.id),lesson);
  } else assert.equal(lesson,undefined);
  assert.equal(buildCombatStudy(id,()=>false),undefined);
}
assert.ok(buildCombatStudy("boxing-jab",e=>Boolean(approvedCoachMedia(e))),"Actual reviewed jab media must exist");
assert.ok(buildCombatStudy("kick-front",e=>Boolean(approvedCoachMedia(e))),"Actual reviewed front kick media must exist");
assert.equal(restoreCombatStudy(COMBAT_STUDY_PREFIX+"invented-kick"),undefined);
assert.equal(restoreCombatStudy("boxing-kickboxing"),undefined);
assert.equal(buildCombatStudy("chest-press",()=>true),undefined);
assert.equal(JSON.stringify(originalCombat),unchangedCombat);
assert.deepEqual(combatStudyRequest("Hey Flex, teach me kickboxing!"),{id:"boxing-stance"});
assert.deepEqual(combatStudyRequest("Show me the jab"),{id:"boxing-jab"});
assert.deepEqual(combatStudyRequest("Teach me the front kick"),{id:"kick-front"});
for (const phrase of ["Start kickboxing","My knee hurts, teach me kickboxing","How many rounds?","Can I kick today?","How do I do a jab?","Teach me anything"]) assert.equal(combatStudyRequest(phrase),undefined,phrase);
assert.ok(handler.indexOf("if (safetyConcern(phrase))")<handler.indexOf("const combatRequest = combatStudyRequest(phrase)"));
assert.ok(handler.indexOf("const combatRequest = combatStudyRequest(phrase)")<handler.indexOf("questionResolver.answer"));
assert.match(route,/const canLoadCombatStudy=weakCanReplace && !cardioPreview && !safetyHold && !safetyHoldRef.current/);
assert.match(route,/session.workout.id.startsWith\(COMBAT_STUDY_PREFIX\).*approvedCoachMedia/);
console.log("PASS combat study: exact original skill catalogue and prescriptions, approved-demo gate, saved ID validation, narrow navigation, safety before routing, no original modifications.");
