// Local, deterministic goal recommendations; no paid AI calls or profile upload.
export const GOAL_AREAS = ["Chest", "Shoulders", "Back", "Arms", "Core", "Thighs", "Calves"] as const;
export type GoalArea = (typeof GOAL_AREAS)[number];
export type GoalProfile = { priorities: GoalArea[]; clearance: "restricted" | "cleared" };
type Recommendation = { id: string; title: string; reason: string };
const options: (Recommendation & { areas: GoalArea[] })[] = [
  { id: "push-arms", title: "Push + Arm Finisher", areas: ["Chest","Shoulders","Arms"], reason: "Chest, delts and triceps." },
  { id: "pull-arms", title: "Pull + Arm Finisher", areas: ["Back","Shoulders","Arms"], reason: "Back, rear delts and biceps." },
  { id: "cardio-core", title: "Cardio / Shadow Boxing + Core", areas: ["Core"], reason: "Core and conditioning; includes standing activity and must fit your clearance." },
  { id: "legs", title: "Legs", areas: ["Thighs","Calves"], reason: "Lower-body development; check equipment and clinician limits." },
  { id: "weak-point-pump", title: "Optional Weak Point Pump", areas: ["Shoulders","Arms","Back"], reason: "Additional upper-body isolation, if recovered." },
];
export function recommendGoalWorkouts(profile: GoalProfile): Recommendation[] {
  // Broad non-clearance must never be interpreted as clearance for a seated
  // exercise. Even transfers, bracing and equipment setup may load an injury.
  if (profile.clearance !== "cleared" || !profile.priorities.length) return [];
  const selected = new Set(profile.priorities);
  const score = (item: typeof options[number]) => item.areas.filter(a => selected.has(a)).length;
  return options.filter(o => score(o) > 0)
    .sort((a,b) => score(b)-score(a))
    .map(({id,title,reason}) => ({id,title,reason}));
}
