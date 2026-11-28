// Draft-only import. Imported approval flags are never trusted.
export function validateImport(input) {
  const fail = (msg) => { throw new Error(msg); };
  const isText = v => typeof v === "string" && v.trim().length > 0 && v.length <= 500;
  if (!input || input.schema !== "m3-flex-import-draft-v1" || !Array.isArray(input.workouts) || !input.workouts.length || input.workouts.length > 100) fail("Invalid FLEX import schema or workout count.");
  const days = new Set();
  let exercises = 0, sets = 0;
  for (const w of input.workouts) {
    if (!w || !isText(w.id) || days.has(w.id) || !isText(w.name) || !Array.isArray(w.exercises) || !w.exercises.length || w.exercises.length > 100) fail("Invalid or duplicate workout.");
    days.add(w.id);
    const ids = new Set();
    for (const e of w.exercises) {
      if (!e || !isText(e.id) || ids.has(e.id) || !isText(e.exercise) || !isText(e.source_label) || !Number.isSafeInteger(e.sets) || e.sets < 1 || e.sets > 100) fail("Invalid or duplicate exercise, or invalid set count.");
      ids.add(e.id);
      if (!Object.hasOwn(e,"reps") || !Object.hasOwn(e,"weight") || !Object.hasOwn(e,"rest_seconds")) fail("Missing source fields; use null for absent values.");
      if (e.rest_seconds !== null && (!Number.isSafeInteger(e.rest_seconds) || e.rest_seconds < 0 || e.rest_seconds > 3600)) fail("Invalid rest time.");
      exercises++; sets+=e.sets;
    }
  }
  return {source:input, exercises, sets, workouts:input.workouts.length, status:"draft", paidGeneration:false, playable:false};
}
export function mediaCandidateKey(e) {
  const key = `${e.exercise}|${e.equipment}`.toLowerCase().trim();
  return ({
    "incline bench press|dumbbell":"inclineDumbbellPress",
    "hammer curl|dumbbell":"hammerCurl",
    "bench press|barbell":"benchPress",
    "squat|barbell":"squat",
    "romanian deadlift|barbell":"romanianDeadlift"
  })[key] || null;
}
