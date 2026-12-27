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
assert.match(reply("What is my protein target?",strength),/45 g protein/);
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
assert.match(reply("Repeat",{dialogue:["Flex: Your earlier answer."]}),/Your earlier answer/);
assert.match(reply("How does my form look?",strength),/cannot reliably see/);
assert.match(reply("What is next?",{next:"Chest press"}),/Next is Chest press/);
assert.match(reply("Encourage me",strength),/safe|controlled|progress|rest/i);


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
assert.match(contextBuilder,/historyReadable && lastStrength && lastSet/);
assert.match(handler,/if \(safetyHoldRef.current\) return;/);
assert.match(handler,/marcusQuestionPart\(phrase\)/);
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
