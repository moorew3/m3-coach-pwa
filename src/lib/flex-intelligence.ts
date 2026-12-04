import type { AppState } from "./store";

export const DISCIPLINES = ["strength","martial arts","nutrition","conditioning","mobility","recovery"] as const;
export type FlexProfile = { goal: string; equipment: string; foodPreferences: string };
export const EMPTY_FLEX_PROFILE: FlexProfile = { goal: "", equipment: "", foodPreferences: "" };

export function normalizeFlexProfile(value: Partial<FlexProfile> | undefined): FlexProfile {
  const clean = (v: unknown) => typeof v === "string" ? v.trim().slice(0,300) : "";
  return { goal: clean(value?.goal), equipment: clean(value?.equipment), foodPreferences: clean(value?.foodPreferences) };
}

/** Existing store is the sole source. No assumed meals, measured calories,
 * clinical clearance or automatically fabricated training records. */
export function flexSnapshot(state: AppState, date: string, workoutDate = date) {
  const profile = normalizeFlexProfile(state.flexProfile);
  const day = state.nutrition[date];
  const entries = day?.entries ?? [];
  const sum = (key: "cal"|"protein"|"carbs"|"fat") => entries.reduce((n,e)=>n+(Number.isFinite(e[key]) && e[key]>=0 ? e[key] : 0),0);
  const history = (state.v2History ?? []).filter(r=>r.date<=workoutDate).slice().sort((a,b)=>b.date.localeCompare(a.date));
  const today = history.filter(r=>r.date===workoutDate);
  const recent = history.slice(0,6).map(r=>({date:r.date,title:r.title,minutes:Math.round(r.elapsedSeconds/60)}));
  const trainingDay = day?.trainingDay ?? (today.length>0 ? true : undefined);
  const target = trainingDay===undefined ? null : trainingDay ? state.targets.trainingCal : state.targets.restCal;
  return {profile, recent, todaySessions:today.length, nutrition:{
    logged:entries.length>0, calories:sum("cal"), protein:sum("protein"), carbs:sum("carbs"), fat:sum("fat"), water:day?.water??0,
    calorieTarget:target, proteinTarget:state.targets.protein, trainingDay
  }};
}

export function flexContextLine(s: ReturnType<typeof flexSnapshot>) {
  const n=s.nutrition;
  return [
    s.profile.goal && "Goal: "+s.profile.goal,
    s.profile.equipment && "Available equipment: "+s.profile.equipment,
    s.profile.foodPreferences && "Food preferences: "+s.profile.foodPreferences,
    "Completed V2 session records today: "+s.todaySessions,
    s.recent.length ? "Recent logged sessions: "+s.recent.map(r=>r.date+" "+r.title+" ("+r.minutes+" min)").join("; ") : "No V2 history logged.",
    n.logged ? "Nutrition logged so far: "+n.calories+" kcal; "+n.protein+" g protein; "+n.carbs+" g carbs; "+n.fat+" g fat." : "No food entries logged today; actual intake unknown.",
    n.calorieTarget!==null ? "Selected calorie target: "+n.calorieTarget : "Training/rest calorie target not selected.",
    "Saved protein target: "+n.proteinTarget+" g."
  ].filter(Boolean).join(" ").slice(0,1800);
}

/** Deterministic, offline baseline; never masquerades as generative AI. */
export function localFlexReply(message: string, s: ReturnType<typeof flexSnapshot>, workout: string, exercise?: string): string {
  const q=message.toLowerCase();
  if (/chest pain|faint|dizz|numb|sharp pain|severe pain/.test(q)) return "Stop the exercise. Seek appropriate medical care; urgent symptoms may require emergency help. I cannot diagnose you.";
  if (/nutrition|eat|meal|protein|calor|food|macros|hydration|water/.test(q)) {
    const n=s.nutrition;
    const context=n.logged ? "You logged "+n.calories+" kcal and "+n.protein+" g protein so far today." : "You have no food entries logged today; I cannot infer what you ate.";
    return context+" Your saved protein target is "+n.proteinTarget+" g. Use the nutrition log for your actual intake and choose meals that fit your preferences and training needs.";
  }
  if (/boxing|kickbox|martial|punch|kick|combat/.test(q)) return "Use the existing boxing or kickboxing workout for technique drills. Work at a controlled pace; camera feedback cannot verify contact force or hidden joint movement. Choose skill work that fits your recovery.";
  if (/recover|rest|fatigue|tired|sore|pain/.test(q)) return "Review how you feel before training. Avoid increasing intensity if recovery is poor or a movement causes pain. Use movement review when you need individual restrictions.";
  if (/today|train|workout|plan|strength|muscle|cardio|conditioning/.test(q)) return "Your selected workout is "+workout+(exercise?". Current movement: "+exercise:"")+". "+(s.todaySessions?"You have "+s.todaySessions+" completed V2 session record(s) today; review recovery before adding more work.":"There is no completed V2 session record today.")+" I can use your saved goals, nutrition and training history, but cannot infer readiness from missing data.";
  return "Local coaching is available for your workout, nutrition, martial arts and recovery. Ask about one of these; open-ended AI conversation requires an authorized connection.";
}
