import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const route=readFileSync(new URL('../src/routes/v2.tsx',import.meta.url),'utf8');
test('glasses audio test uses only existing Marcus voice and does not start workout',()=>{
 const handler=route.split('const testCoachAudio = async () => {')[1].split('  };')[0];
 assert.match(handler,/unlockRecordedCoachAudio\(\)/);
 assert.match(handler,/\/media\/marcus-trainer\/voiceOn.mp3/);
 assert.doesNotMatch(handler,/dispatch\(/);
 assert.match(route,/data-testid="marcus-glasses-audio-test" disabled=\{session.running\}/);
});
test('first set uses full coaching, subsequent sets shorter movement or breathing cues',()=>{
 assert.match(route,/session.setIndex === 0 \? "full" : session.setIndex % 2 === 1 \? "movement" : "breathing"/);
 assert.match(route,/controller.abort\(\);\s*stopMarcusTrainer\(\)/);
});
test('rest and transition reminders include recovery programs without crossing footage lanes',()=>{
 assert.match(route,/\["work", "rest", "transition"\]\.includes\(session.phase\)/);
 assert.match(route,/session.phase === "rest" \|\| session.phase === "transition"\) && session.phaseSecondsLeft === 5/);
 assert.match(route,/if \(lane === "no-cast"\) void playMarcusTrainer/);
 assert.match(route,/else if \(sceneAudio\(exercise,lane\)\)/);
});
