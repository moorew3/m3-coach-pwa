import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {flexVoiceIntent} from "../src/lib/flex-voice-intent.ts";
const route=readFileSync(new URL("../src/routes/v2.tsx",import.meta.url),"utf8");
const player=readFileSync(new URL("../src/components/CoachMotion.tsx",import.meta.url),"utf8");
test("directed workout command is precise",()=>assert.deepEqual(flexVoiceIntent("Flex, next exercise"),{kind:"command",text:"next exercise"}));
test("question containing start is not a command",()=>assert.equal(flexVoiceIntent("Flex, how do I start a workout?").kind,"conversation"));
test("question about nutrition does not mutate workout",()=>assert.equal(flexVoiceIntent("Hey Flex, what should I eat next?").kind,"conversation"));
test("background room conversation is ignored",()=>assert.equal(flexVoiceIntent("I should start dinner").kind,"ignore"));
test("plain pause and stop work without address when not suppressed by playback",()=>{
 assert.equal(flexVoiceIntent("pause").kind,"command");assert.equal(flexVoiceIntent("stop").text,"stop workout");
});
test("numbers only mutate state on explicit directed instruction",()=>{
 assert.equal(flexVoiceIntent("Flex set weight to 25 pounds").kind,"command");assert.equal(flexVoiceIntent("Flex should I lift 25 pounds?").kind,"conversation");assert.equal(flexVoiceIntent("I did 8 reps").kind,"ignore");
});
test("actual playback drives presence instead of requested playback alone",()=>{
 assert.match(player,/playbackRef\.current\?\.\(isPlaying && !failed\)/);assert.match(route,/demonstrating: Boolean\([^\n]*actualMotionPlaying/);
});
test("paused demonstration does not start workout; repeat does not reset set",()=>{
 assert.match(route,/case "showDemo":[\s\S]*?if \(!session\.running\) setPreviewMotion\(true\)/);
 const repeat=route.split('case "repeat":')[1].split('case "showDemo":')[0];assert.match(repeat,/playMarcusTrainer/);assert.doesNotMatch(repeat,/select-exercise/);
});
test("workout switching is disabled in active or paused incomplete sessions",()=>{
 assert.match(route,/const maySwitchWorkout = !session\.running/);assert.match(route,/disabled=\{!maySwitchWorkout\}/);
});
