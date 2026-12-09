// M3 FLEX scenario preparation prototype. Trusted manifest must be supplied by a server-side approved registry; do not accept it from client requests.
export function prepareScenario(request, locked) {
  // This is a planning adapter, never a renderer or medical-clearance system.
  if (!request || typeof request.exercise !== "string" || !request.exercise.trim() || request.exercise.length > 160) throw new Error("Invalid exercise");
  if (!Number.isInteger(request.reps) || request.reps < 1 || request.reps > 50) throw new Error("Invalid repetitions");
  if (!["recovery","standard"].includes(request.mode)) throw new Error("Invalid mode");
  if (!["front","side","45-degree"].includes(request.camera)) throw new Error("Invalid camera");
  const validHash = value => typeof value === "string" && /^[a-f0-9]{64}$/.test(value);
  if (!locked || !validHash(locked.avatarSha256) || !validHash(locked.voiceSha256) || !validHash(locked.workflowSha256) || locked.ownerApproved !== true) return {state:"blocked",reason:"Verified owner-approved identity and workflow manifest required"};
  if (request.mode === "standard" && locked.standardCleared !== true) return {state:"blocked",reason:"Medical clearance required for standard training"};
  const exercise = request.exercise.trim().toLowerCase().replace(/\s+/g," ");
  const entry = (locked.catalog ?? []).find(x => x.name === exercise || (x.aliases ?? []).includes(exercise));
  if (!entry || entry.reviewed !== true) return {state:"review_required",reason:"New or unreviewed movement; do not generate or coach automatically",exercise};
  if (request.mode === "recovery" && (entry.recoveryApproved !== true || entry.leftLegUnloaded !== true || locked.recoveryCleared !== true)) return {state:"blocked",reason:"Movement-specific medical clearance and unloaded left leg required"};
  if (!validHash(entry.motionSha256)) return {state:"review_required",reason:"Verified motion reference required",exercise};
  return {state:"prepared",renderAuthorized:false,coach:"Flex",exercise:entry.name,reps:request.reps,camera:request.camera,mode:request.mode,identity:{avatarSha256:locked.avatarSha256,voiceSha256:locked.voiceSha256,workflowSha256:locked.workflowSha256},motionSha256:entry.motionSha256,reviewRequired:true};
}
