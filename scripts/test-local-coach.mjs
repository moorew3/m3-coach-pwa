import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import ts from "typescript";
const source=await readFile("src/v2/local-coach.ts","utf8");
const js=ts.transpileModule(source,{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.ESNext}}).outputText;
const {localCoachReply:reply}=await import("data:text/javascript;base64,"+Buffer.from(js).toString("base64"));
const c={exercise:"Lat Pulldown",target:"8–10",setNumber:2,totalSets:3,next:"Seated Row",restSeconds:90,cues:["Keep chest lifted.","Drive elbows down."],camera:{active:false}};
assert.match(reply("How many reps?",c),/8–10.*Set 2 of 3/);
assert.match(reply("What is next?",c),/Seated Row/);
assert.match(reply("How do I do this?",c),/Drive elbows down/);
assert.match(reply("How does my form look?",c),/cannot reliably see/);
assert.match(reply("How long is rest?",{...c,phase:"rest",remainingSeconds:12}),/12 seconds/);
assert.match(reply("I have chest pain",c),/emergency medical help/);
assert.match(reply("my shoulder hurts",c),/Stop the movement/);
const noRawRepeat=reply("say that again",{...c,dialogue:["Flex: Drive elbows down."]});
assert.match(noRawRepeat,/need the original question/);
assert.doesNotMatch(noRawRepeat,/Drive elbows down/);
assert.match(reply("tell me today's news",c),/cannot answer/);
assert.doesNotMatch(source,/\bfetch\s*\(/);
const route=await readFile("src/routes/v2.tsx","utf8");
assert.match(route,/questionResolver\.answer\(\{/);
assert.match(route,/readContext:\(\)=>readCurrentCoachContext\.current/);
assert.doesNotMatch(route,/askLiveCoach\(phrase, context\)/);
assert.doesNotMatch(route,/speakCoachReplyWhenReady\(line, true\)/);
assert.match(route,/No approved exact recording/);
console.log("PASS: local coaching facts, safety, repeat, unsupported question and metered-call guard.");

const intentSource=await readFile("src/v2/marcus-question-intent.ts","utf8");
const intentJs=ts.transpileModule(intentSource,{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.ESNext}}).outputText;
const {marcusQuestionPart:part}=await import("data:text/javascript;base64,"+Buffer.from(intentJs).toString("base64"));
for (const [question,expected] of [["Hey Flex, how should I breathe?","breathing"],["When do I exhale?","breathing"],["How do I set up?","setup"],["Explain the movement.","movement"],["How do I do this?","full"]]) assert.equal(part(question),expected);
for (const question of ["How many reps?","How do I breathe with chest pain?","I cannot breathe","How do I set up with my injury?","How much weight?","How does my form look?","Say that again"]) assert.equal(part(question),undefined);
assert.match(route,/playMarcusTrainer\(exercise\.motionKey, part\)/);
assert.match(route,/replyRecording\.motionKey, replyRecording\.part/);
console.log("PASS: approved Marcus segment routing and replay, dynamic and medical questions excluded.");

/** Release guard: the active V2 introduction still uses the approved trainer
 * recording. Keep the exact retired short pack available in production builds
 * as an owner-deployment recovery source; do not preload it in the app. */
const pkg=JSON.parse(await readFile("package.json","utf8"));
assert.equal(pkg.scripts["assets:restore-legacy-marcus"],"node scripts/fetch-marcus-audio.mjs");
assert.match(pkg.scripts.build,/node scripts\/fetch-marcus-audio\.mjs && node scripts\/fetch-marcus-trainer\.mjs/);
assert.match(pkg.scripts.build,/fetch-marcus-trainer\.mjs && node scripts\/fetch-approved-motion\.mjs && node scripts\/fetch-cinematic-previews\.mjs && vite build/);
const legacy=await readFile("scripts/fetch-marcus-audio.mjs","utf8");
assert.match(legacy,/public\/media\/marcus\/intro\.wav/);
assert.match(legacy,/public\/media\/marcus\/cues\.wav/);
const cue=await readFile("src/v2/marcus-cue-audio.ts","utf8");
assert.match(cue,/MARCUS_GENERAL_RECORDINGS\.intro\.url/);
assert.doesNotMatch(cue,/\/media\/marcus\/(intro|cues)\.wav/);
assert.match(cue,/playRecordedCoachAudio\(INTRO_URL, "marcus", undefined, waitForEnd\)/);
assert.match(cue,/preloadRecordedCoachAudio\(INTRO_URL\)/);
for (const call of route.matchAll(/playMarcusCue\(("[^"]+"|'[^']+')/g)) assert.equal(call[1],'"intro"');
const manifest=await readFile("src/v2/marcus-trainer-recordings.ts","utf8");
assert.match(manifest,/"intro":\s*\{\s*"url": "\/media\/marcus-trainer\/intro\.mp3"/);
const audit=JSON.parse(await readFile("scripts/marcus-trainer-audit.json","utf8"));
assert.equal(audit.voiceId,"0fadce1e82af494a93873aa38ea8d106");
assert.equal(audit.recordings.length,67);
assert.ok(audit.recordings.some(item=>item.key==="intro"&&item.duration>1&&item.sha256));
console.log("PASS: canonical intro retains approved Marcus, exact retired pack remains recoverable and active media validation retained.");
