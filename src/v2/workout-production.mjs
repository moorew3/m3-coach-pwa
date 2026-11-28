import {validateImport,mediaCandidateKey} from "./workout-import.mjs";
const VOICE={name:"Marcus - Warm & Friendly",locale:"en-US",id:"0fadce1e82af494a93873aa38ea8d106"};
const keyOf=e=>[e.exercise,e.equipment].map(x=>String(x??"").trim().toLowerCase()).join("|");
const rules={
 "incline bench press|dumbbell":["Incline dumbbell bench press","Exact inclined bench and two dumbbells. Demonstrate controlled lowering and pressing.","Supported incline press setup requires clearance; no foot bracing."],
 "hammer curl|dumbbell":["Dumbbell hammer curl","Neutral-grip dumbbell curl, elbow stationary, controlled lowering.","Seated hammer curls, candidate C02; verify current support and restrictions."],
 "bench press|barbell":["Barbell bench press","Flat bench, rack and straight bar; safe racking and controlled lowering.","Hold: barbell transfer and unracking without foot bracing need assessment."],
 "incline curl|dumbbell":["Incline dumbbell curl","Inclined bench, upper arms behind torso, controlled elbow flexion.","Supported incline position requires clearance and safe weight handoff."],
 "reverse fly|dumbbell":["Dumbbell reverse fly","Show actual dumbbell rear-delt fly setup, not a row.","Clinician review of chest-supported setup without foot loading."],
 "squat|barbell":["Barbell squat","Rack and barbell, demonstrate only standard cleared movement.","Blocked: no equivalent loaded squat in non-weight-bearing mode."],
 "leg extension|machine":["Machine leg extension","Correct seated machine, thigh support and pad placement.","Blocked: machine pad pressure and transfer require clinician review."],
 "romanian deadlift|barbell":["Barbell Romanian deadlift","Barbell hip hinge with controlled descent, not a squat.","Blocked: standing loaded hip hinge is not non-weight-bearing."],
 "knee raise|captain's chair":["Captain's chair knee raise","Forearm-supported station, controlled knee raise.","Blocked: station access, exit and injured limb motion require review."],
 "overhead press|barbell":["Barbell overhead press","Exact barbell and safe rack setup, no dumbbell substitution.","Seated supported setup requires clinician approval and safe handoff."],
 "seated wide-grip row|cable":["Seated wide-grip cable row","Wide-grip attachment and correct horizontal cable path.","No injured-foot brace; exact alternate seating and anchor need review."],
 "lateral raise|cable":["Cable lateral raise","Low cable anchor, lateral arm motion; not dumbbell footage.","Seated cable setup with no foot loading requires clearance."],
 "chin up|bodyweight":["Chin-up","Underhand pull-up grip; full station and controlled movement.","Blocked: mounting and dismounting require review; no assumed replacement."]
};
export function buildProductionPlan(input){
 const draft=validateImport(input);
 const workouts=draft.source.workouts.map(w=>{
  const scenes=w.exercises.map(e=>{
   const key=keyOf(e),rule=rules[key];
   const unresolved=!e.equipment||(/\.\.\.|…/.test(e.source_label))||Array.isArray(e.flags)&&e.flags.includes("equipment_truncated");
   const label=rule?.[0]??e.exercise;
   return {id:e.id,original:e,standard:{status:unresolved?"equipment-unresolved":"media-review-required",candidateMotionKey:unresolved?null:mediaCandidateKey(e),shot:rule?.[1]??"Confirm exact equipment and movement before preparing a full-body reference shot."},
   recovery:{status:"clinician-review-required",candidateSceneId:key==="hammer curl|dumbbell"?"C02":null,reviewNote:rule?.[2]??"No automatically enabled adaptation; assess support, equipment and transfer."},
   narration:{voice:VOICE,firstSet:"Next: "+label+". Follow your approved setup and prescribed repetitions. Keep the movement controlled. Stop if you experience pain.",laterSets:"Next set. Use your approved form and prescribed repetitions.",rest:"Rest for the prescribed interval.",renderStatus:"not-rendered"},
   prescription:{reps:e.reps,weight:e.weight,restSeconds:e.rest_seconds,status:e.reps==null||e.rest_seconds==null?"needs-prescription":"needs-review"}};
  });
  const timeline=[{kind:"warmup",status:"needs-approved-prescription"}];
  for(const scene of scenes){for(let n=1;n<=scene.original.sets;n++){timeline.push({kind:"set",exerciseId:scene.id,set:n,reps:scene.prescription.reps,requiresActualConfirmation:true});if(n<scene.original.sets)timeline.push({kind:"rest",seconds:scene.prescription.restSeconds});}timeline.push({kind:"transition",status:"needs-prescription"});}
  timeline.push({kind:"cooldown",status:"needs-approved-prescription"});
  return {id:w.id,name:w.name,day:w.day??null,scenes,timeline,playable:false};
 });
 return {schema:"m3-flex-production-plan-v1",source:draft.source,avatar:{identity:"approved-original-coach",referenceVerification:"required"},voice:VOICE,workouts,totals:{workouts:draft.workouts,exercises:draft.exercises,sets:draft.sets},releaseStatus:"draft-review-only",paidGeneration:false,playable:false};
}
