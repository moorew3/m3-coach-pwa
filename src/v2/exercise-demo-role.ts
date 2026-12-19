// Coach identity and the cast of exercise demonstrators are separate.
// Classify only the already-selected media; this never changes the motion,
// approved coach reference, voice, review gate, training prescription or timer.
export type ExerciseDemoRole = "flex" | "athlete" | "athlete-review";
export function exerciseDemoRole({reviewCandidate,recovered}: {
  reviewCandidate:boolean; recovered:boolean;
}): ExerciseDemoRole {
  return reviewCandidate ? "athlete-review" : recovered ? "athlete" : "flex";
}
export function exerciseDemoLabel(role:ExerciseDemoRole, movement:string) {
  return role === "athlete-review" ? "Independent athlete demonstration (review only): " + movement :
    role === "athlete" ? "Reviewed athlete demonstration: " + movement :
    "Approved Flex demonstration: " + movement;
}
export function coachPresenceDuringDemo({presence, splitCoachDemo, stageShowsVideo, role}: {
  presence:string; splitCoachDemo:boolean; stageShowsVideo:boolean; role:ExerciseDemoRole;
}) {
  return presence === "demonstrating" && stageShowsVideo && (splitCoachDemo || role !== "flex") ?
    "Flex · Coaching" : undefined;
}
