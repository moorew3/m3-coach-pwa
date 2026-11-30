import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {flexVoiceIntent} from "../src/lib/flex-voice-intent.ts";
test("explicit directed commands work",()=>{
 assert.deepEqual(flexVoiceIntent("Flex, next exercise."),{kind:"command",text:"next exercise"});
 assert.equal(flexVoiceIntent("Flex set weight to twenty pounds").kind,"command");
 assert.equal(flexVoiceIntent("Coach, log nine reps").kind,"command");
});
test("questions containing navigation or numerical words remain conversation",()=>{
 for(const q of ["Flex what should I eat next?","Flex should I lift 20 pounds?","Flex how do I start a workout?"])assert.equal(flexVoiceIntent(q).kind,"conversation");
});
test("incidental room speech cannot change the workout",()=>{
 for(const q of ["I got nine reps","I should start dinner","next time we go"])assert.equal(flexVoiceIntent(q).kind,"ignore");
});
test("plain pause and stop recognized, symptom report routed to coaching",()=>{
 assert.equal(flexVoiceIntent("pause").kind,"command");assert.equal(flexVoiceIntent("stop").text,"stop workout");assert.equal(flexVoiceIntent("I have chest pain").kind,"conversation");
});
test("only V2 activates strict routing; stale recognizers cannot overwrite newer sessions",()=>{
 const voice=readFileSync(new URL("../src/lib/voice-commands.ts",import.meta.url),"utf8");
 const route=readFileSync(new URL("../src/routes/v2.tsx",import.meta.url),"utf8");
 assert.match(voice,/if \(rec !== r \|\| !wanted\) return/);
 assert.match(voice,/recordedCoachSpeechActive\(\).*liveFlexSpeaking\(\)/);
 assert.match(route,/setStrictWorkoutCommands\(true\)/);
 assert.match(route,/setStrictWorkoutCommands\(false\)/);
 const repeat=route.split('case "repeat":')[1].split('case "showDemo":')[0];
 assert.doesNotMatch(repeat,/select-exercise/);
});
