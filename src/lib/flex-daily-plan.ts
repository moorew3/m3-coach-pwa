import type { AppState } from "./store";
import type { V2Workout } from "../v2/types";

export type DailyReadiness = "unknown" | "ready" | "low-energy" | "symptoms";
export type DailyFocus = "scheduled" | "strength" | "martial arts" | "conditioning" | "mobility";
export type FlexDailyCheck = { date: string; readiness: DailyReadiness; focus: DailyFocus };
export function dailyCheckFor(raw: FlexDailyCheck | undefined, date: string): FlexDailyCheck {
  const readiness = raw?.date === date && ["ready","low-energy","symptoms"].includes(raw.readiness) ? raw.readiness : "unknown";
  const focus = raw?.date === date && ["strength","martial arts","conditioning","mobility"].includes(raw.focus) ? raw.focus : "scheduled";
  return {date, readiness, focus};
}

const categoryMatches = (w: V2Workout, focus: DailyFocus) => {
  if (focus === "scheduled") return true;
  const count = w.exercises.filter(e =>
    focus === "martial arts" ? e.category === "boxing" || e.category === "kickboxing" :
    focus === "conditioning" ? e.category === "cardio" :
    focus === "mobility" ? e.category === "mobility" : e.category === "strength").length;
  return count > 0 && count >= Math.ceil(w.exercises.length / 2);
};

export function flexDailyPlan(state: AppState, date: string, nutritionDate: string, scheduled: V2Workout, catalog: readonly V2Workout[]) {
  const check = dailyCheckFor(state.flexDailyCheck,date);
  const history = (state.v2History ?? []).filter(r=>r.date<=date);
  const today = history.filter(r=>r.date===date);
  const latest = history.slice().sort((a,b)=>b.date.localeCompare(a.date))[0];
  const logged = state.nutrition[nutritionDate];
  const entries = logged?.entries ?? [];
  const protein = entries.reduce((sum,e)=>sum+(Number.isFinite(e.protein)&&e.protein>=0?e.protein:0),0);
  const calories = entries.reduce((sum,e)=>sum+(Number.isFinite(e.cal)&&e.cal>=0?e.cal:0),0);
  const target = logged ? (logged.trainingDay?state.targets.trainingCal:state.targets.restCal) : null;
  const nutrition = entries.length ? "Logged so far: "+Math.round(calories)+" kcal and "+Math.round(protein)+" g protein. Compare with your saved targets; missing entries are not missing meals." :
    "No food entries yet. Log your actual intake; choose balanced meals that fit your dietary needs.";
  const recovery = today.length ? "You have a completed session record today. Review recovery before adding further training." :
    latest ? "Most recent V2 session: "+latest.title+" on "+latest.date+". Check soreness, energy and any restrictions before training." :
    "No completed V2 history yet. Establish a baseline; do not infer readiness from missing records.";
  const common = {check,nutrition,recovery,proteinTarget:state.targets.protein,calorieTarget:target};
  if (check.readiness === "symptoms") return {...common, status:"stop" as const, workoutId:null, headline:"Stop and review symptoms",detail:"Do not begin exercise with concerning symptoms. Seek appropriate medical advice; urgent symptoms may require emergency care."};
  if (check.readiness === "unknown") return {...common,status:"review" as const,workoutId:null,headline:"How are you feeling today?",detail:"Choose a readiness status before Flex suggests a workout. This is a self-report, not medical clearance."};
  if (check.readiness === "low-energy") return {...common,status:"recovery" as const,workoutId:null,headline:"Recovery takes priority",detail:"Consider rest or clinician-permitted gentle mobility. Do not add intensity automatically."};
  if (today.length) return {...common,status:"recovery" as const,workoutId:null,headline:"Review today's training before adding more",detail:"Flex will not automatically stack another workout on a completed session."};
  if (logged?.trainingDay === false) return {...common,status:"recovery" as const,workoutId:null,headline:"Rest day selected",detail:"Keep your selected rest-day targets and review recovery. Change the day setting deliberately if your plan changes."};
  const candidates = catalog.filter(w=>categoryMatches(w,check.focus));
  const chosen = categoryMatches(scheduled,check.focus) ? scheduled :
    candidates.find(w=>w.id!==latest?.workoutId) ?? candidates[0];
  if (!chosen) return {...common,status:"review" as const,workoutId:null,headline:"No matching existing workout",detail:"Choose an existing workout manually; Flex will not invent an exercise prescription."};
  return {...common,status:"training" as const,workoutId:chosen.id,headline:chosen.title,detail:"Suggested from your existing program. Review equipment, technique, workload and restrictions before selecting it. No sets or weights are changed."};
}
