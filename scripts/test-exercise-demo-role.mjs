import assert from "node:assert/strict";
import {createHash} from "node:crypto";
import {readFile} from "node:fs/promises";
import {stripTypeScriptTypes} from "node:module";
const source=await readFile("src/v2/exercise-demo-role.ts","utf8");
const {exerciseDemoRole:role,exerciseDemoLabel:label,coachPresenceDuringDemo:presence}=await import("data:text/javascript;base64,"+Buffer.from(stripTypeScriptTypes(source)).toString("base64"));
assert.equal(role({reviewCandidate:false,recovered:false}),"flex");
assert.equal(role({reviewCandidate:false,recovered:true}),"athlete");
assert.equal(role({reviewCandidate:true,recovered:false}),"athlete-review");
assert.match(label("athlete-review","Band pull-aparts"),/review only.*Band pull-aparts/);
assert.match(label("athlete","Chest press"),/athlete demonstration.*Chest press/);
assert.match(label("flex","Hammer curl"),/Approved Flex demonstration/);
assert.equal(presence({presence:"demonstrating",splitCoachDemo:false,stageShowsVideo:true,role:"athlete"}),"Flex · Coaching");
assert.equal(presence({presence:"demonstrating",splitCoachDemo:false,stageShowsVideo:true,role:"athlete-review"}),"Flex · Coaching");
assert.equal(presence({presence:"demonstrating",splitCoachDemo:false,stageShowsVideo:false,role:"athlete"}),undefined);
assert.equal(presence({presence:"speaking",splitCoachDemo:true,stageShowsVideo:true,role:"athlete"}),undefined);
const route=await readFile("src/routes/v2.tsx","utf8");
const video=await readFile("src/components/CoachMotion.tsx","utf8");
assert.match(route,/src=\{COACH_REFERENCE\} alt="Flex, your approved personal coach"/);
assert.match(route,/Voice · \{FLEX_VOICE_NAME\}/);
assert.match(route,/const reviewBand = circuit && cardioPreview && bandReview && workout.id === LOW_IMPACT_CARDIO.id/);
assert.match(route,/const selectedDemo = circuit \? circuitMedia : splitCoachDemo && preferIndependentDemo \? \(recoveredMedia \?\? media\) : \(media \?\? recoveredMedia\)/);
assert.match(route,/Athlete demo · Flex coaching/);
assert.match(video,/<video[\s\S]*?\bmuted\b/);
console.log("PASS: independent athlete roles, review-only distinction, fixed Flex coach reference and voice, unchanged media selection and muted footage.");

// Exercise balance is a motion gate, independent of the identity gate.
// Import the same runtime selectors with their real dependencies in Node.
const dataUrl=source=>"data:text/javascript;base64,"+Buffer.from(stripTypeScriptTypes(source)).toString("base64");
const reviewUrl=dataUrl(await readFile("src/data/movement-cycle-review.ts","utf8"));
const {MOVEMENT_CYCLE_HOLDS:holds,movementCycleHold:hold,originalMovementCycleHold:originalHold,balancedMovementReplacement:replacement,balancedMovementRate:rate,REJECTED_MOVEMENT_MASTERS:rejectedMasters,isRejectedMovementMaster:isRejected,BALANCED_MOVEMENT_REPLACEMENTS:registry}=await import(reviewUrl);
const identityUrl=dataUrl((await readFile("src/data/coach-identity.ts","utf8")).replace('"./movement-cycle-review"',JSON.stringify(reviewUrl)));
const {coachMotionFor,coachStillFor}=await import(identityUrl);
const {approvedCoachMedia:approved}=await import(dataUrl((await readFile("src/v2/approved-coach-media.ts","utf8")).replace('"@/data/coach-identity"',JSON.stringify(identityUrl))));
const {recoveredMotionFor:recovered}=await import(dataUrl((await readFile("src/v2/recovered-motion-media.ts","utf8")).replace('"@/data/movement-cycle-review"',JSON.stringify(reviewUrl))));
const {hasApprovedRealTimeCoach:rig}=await import(dataUrl((await readFile("src/v2/rig-release.ts","utf8")).replace('"@/data/movement-cycle-review"',JSON.stringify(reviewUrl))));
for(const key of ["reverseStepRow","bulgarianSplitSquat","cablePunch"]){
  assert.ok(hold(key),key);
  assert.match(holds[key].sha,/^[0-9a-f]{40}$/);
  assert.equal(coachMotionFor(key),undefined,key);
  assert.equal(coachStillFor(key),undefined,key);
  assert.equal(approved({motionKey:key,id:"fixture"}),undefined,key);
  assert.equal(recovered({motionKey:key,id:"fixture"}),undefined,key);
  assert.equal(recovered({motionKey:"unknown",id:key}),undefined,key);
  assert.equal(rig(key),false,key);
}
for(const key of ["dumbbellCurl","farmerMarch","squatToCurl"]){
  assert.equal(hold(key),undefined);
  assert.equal(recovered({motionKey:key,id:"fixture"})?.url,"/media/recovered/"+key+".mp4");
}
assert.equal(hold("constructor"),undefined);
assert.ok(coachMotionFor("bandPullApart"));
assert.match(holds.stepAltCurl.sequence,/curl right.*step down; step up, curl left.*step down/);
assert.match(route,/cycleHold\.sequence/);
assert.match(route,/originalMovementCycleHold\(exercise\?\.motionKey\) \? undefined : sessionDemoPreview/);
const lib=await readFile("src/routes/demo-library.tsx","utf8");
assert.match(lib,/movementCycleHold\(exercise\.motionKey\)\?\.sequence/);
console.log("PASS: both media routes, raw coach media, stills, preview and rig withhold confirmed incomplete movements; matching bilateral clips are preserved.");

const reviewed=replacement("stepAltCurl");
assert.ok(originalHold("stepAltCurl"));
assert.equal(hold("stepAltCurl"),undefined);
assert.equal(coachMotionFor("stepAltCurl"),undefined);
assert.equal(coachStillFor("stepAltCurl"),undefined);
assert.equal(approved({motionKey:"stepAltCurl",id:"cardio-step-curl"}),undefined);
assert.equal(rig("stepAltCurl"),false);
assert.equal(recovered({motionKey:"stepAltCurl",id:"cardio-step-curl"})?.url,reviewed.url);
assert.equal(recovered({motionKey:"unknown",id:"stepAltCurl"}),undefined);
assert.equal(replacement("constructor"),undefined);
assert.equal(reviewed.pairs,1);
assert.equal(rate("stepAltCurl",40),14.375*3/40);
assert.equal(rate("stepAltCurl",0),undefined);
assert.equal(rate("reverseStepRow",40),undefined);
const exact=await readFile("public"+reviewed.url);
assert.equal(createHash("sha256").update(exact).digest("hex"),reviewed.sha256);
assert.equal(createHash("sha1").update(`blob ${exact.length}\0`).update(exact).digest("hex"),reviewed.sha);
assert.match(route,/media \?\? replacementMedia/);
console.log("PASS: exact balanced replacement hash, archived original hold, independent role, three planned complete pairs in 40s, no unrelated or identity fallback.");

const {MARCUS_TRAINER_RECORDINGS:recordings}=await import(dataUrl(await readFile("src/v2/marcus-trainer-recordings.ts","utf8")));
const updatedVoice=recordings.stepAltCurl;
assert.equal(updatedVoice.url,"/media/marcus-trainer/stepAltCurl-balanced-v1.mp3");
assert.equal(updatedVoice.setup[1],updatedVoice.movement[0]);
assert.equal(updatedVoice.movement[1],updatedVoice.breathing[0]);
const exactVoice=await readFile("public"+updatedVoice.url);
assert.equal(createHash("sha256").update(exactVoice).digest("hex"),"e03d738ac46832889d74183931f4025bc04b49c832f20945846c53df93f94849");
console.log("PASS: corrected exact Marcus recording and contiguous instruction segments.");

const pressReviewed=replacement("stepShoulderPress");
assert.ok(originalHold("stepShoulderPress"));
assert.equal(hold("stepShoulderPress"),undefined);
assert.equal(coachMotionFor("stepShoulderPress"),undefined);
assert.equal(coachStillFor("stepShoulderPress"),undefined);
assert.equal(approved({motionKey:"stepShoulderPress",id:"fixture"}),undefined);
assert.equal(rig("stepShoulderPress"),false);
assert.equal(recovered({motionKey:"stepShoulderPress",id:"fixture"})?.url,pressReviewed.url);
assert.equal(recovered({motionKey:"unknown",id:"stepShoulderPress"}),undefined);
assert.equal(rate("stepShoulderPress",40),14.375*3/40);
const pressBytes=await readFile("public"+pressReviewed.url);
assert.equal(createHash("sha256").update(pressBytes).digest("hex"),pressReviewed.sha256);
assert.equal(createHash("sha1").update(`blob ${pressBytes.length}\0`).update(pressBytes).digest("hex"),pressReviewed.sha);
const pressVoice=recordings.stepShoulderPress;
assert.equal(pressVoice.url,"/media/marcus-trainer/stepShoulderPress-balanced-v1.mp3");
assert.equal(pressVoice.setup[1],pressVoice.movement[0]);
assert.equal(pressVoice.movement[1],pressVoice.breathing[0]);
assert.equal(createHash("sha256").update(await readFile("public"+pressVoice.url)).digest("hex"),"5fc36815a3e3126500fc093276fe7e5e7a6bda7ff5e2d25daf42b20f51f1f579");
console.log("PASS: exact balanced shoulder-press video and Marcus audio; original hold, independent athlete role, balanced cadence.");


// The owner's explicit rejection survives file renames or accidental metadata
// promotion of a known rejected master. A fresh visual review is still required
// for any re-encoded or new file.
assert.equal(Object.keys(rejectedMasters).length,6);
const cableRejected="c2df795dacd9eb0524ad46d59e1896ed96ccea3b0b597fc63053adb8ee1fb8d7";
assert.equal(isRejected(cableRejected),true);
assert.equal(isRejected(cableRejected.toUpperCase()),true);
assert.match(rejectedMasters[cableRejected],/owner-rejected/);
assert.match(holds.cablePunch.reason,/rejected by the owner/);
assert.deepEqual(holds.cablePunch.equipment,["cable machine","single handle"]);
assert.deepEqual(holds.reverseStepRow.equipment,["cable machine","single handle"]);
assert.deepEqual(holds.bulgarianSplitSquat.equipment,["dumbbells","stable bench"]);
for (const rejectedHash of Object.keys(rejectedMasters)) {
  registry.cablePunch={...reviewed,url:"/media/recovered/mislabeled-replacement.mp4",sha256:rejectedHash};
  try {
    assert.equal(replacement("cablePunch"),undefined);
    assert.ok(hold("cablePunch"));
    assert.equal(recovered({motionKey:"cablePunch",id:"fixture"}),undefined);
  } finally { delete registry.cablePunch; }
}
assert.equal(isRejected(reviewed.sha256),false);
assert.equal(isRejected(pressReviewed.sha256),false);
assert.match(lib,/exercise.category,\.\.\.awaitingEquipment\(exercise\)/);
assert.match(lib,/awaitingEquipment\(exercise\)\.join/);
console.log("PASS: all six rejected exact masters blocked, owner rejection retained, correct search equipment, accepted replacements unchanged.");
