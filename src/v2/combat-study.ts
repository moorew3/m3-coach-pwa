// A review pathway through the existing boxing/kickboxing catalogue,
// not a second workout engine or a claim of skill proficiency.
import { V2_WORKOUTS } from "./catalog";
import type { V2Exercise, V2Workout } from "./types";

const source=V2_WORKOUTS.find(w=>w.id==="boxing-kickboxing");
export const COMBAT_LESSON_GROUPS = [
  {title:"Foundations", ids:["boxing-stance","boxing-guard-reset","boxing-jab","boxing-cross"]},
  {title:"Combinations and defense", ids:["boxing-jab-cross","boxing-defense","boxing-flow-round"]},
  {title:"Kick fundamentals", ids:["kick-knee-chamber","kick-front","kick-round"]},
] as const;
const studyIds: readonly string[]=COMBAT_LESSON_GROUPS.flatMap(g=>[...g.ids]);
export const COMBAT_STUDY_PREFIX="combat-study-v1:";
export const combatStudyExercise=(id:string): V2Exercise | undefined =>
  studyIds.includes(id) ? source?.exercises.find(e=>e.id===id) : undefined;

export function restoreCombatStudy(id:string): V2Workout | undefined {
  if (!id.startsWith(COMBAT_STUDY_PREFIX)) return undefined;
  const exercise=combatStudyExercise(id.slice(COMBAT_STUDY_PREFIX.length));
  if (!exercise) return undefined;
  return {id,title:"Flex lesson · "+exercise.name,
    focus:"Single skill from your existing boxing and kickboxing program; watch first, then practice only with permission.",
    exercises:[{...exercise,cues:[...exercise.cues]}]};
}

export function buildCombatStudy(id:string, hasApprovedDemo:(exercise:V2Exercise)=>boolean): V2Workout|undefined {
  const workout=restoreCombatStudy(COMBAT_STUDY_PREFIX+id);
  return workout && hasApprovedDemo(workout.exercises[0]) ? workout : undefined;
}

/** Explicit requests open the review controls only. Never run a drill from speech. */
export function combatStudyRequest(phrase:string): {id:string}|undefined {
  const q=phrase.trim().toLowerCase().replace(/^(?:hey )?flex[, ]+/,"").replace(/[.!?]+$/,"");
  if (/^(?:teach me|show me how to do|help me learn|help me relearn) (?:boxing|kickboxing)$/.test(q) ||
      /^(?:open|show me) (?:my |the )?(?:boxing|kickboxing) lessons$/.test(q)) return {id:"boxing-stance"};
  const m=/^(?:show me|teach me|review) (?:the )?(boxing stance|guard reset|jab|cross|jab[- ]cross|defensive reset|boxing flow|knee chamber|front kick|round kick)$/.exec(q);
  if (!m) return undefined;
  const names: Record<string,string>={"boxing stance":"boxing-stance","guard reset":"boxing-guard-reset",jab:"boxing-jab",cross:"boxing-cross","jab-cross":"boxing-jab-cross","jab cross":"boxing-jab-cross","defensive reset":"boxing-defense","boxing flow":"boxing-flow-round","knee chamber":"kick-knee-chamber","front kick":"kick-front","round kick":"kick-round"};
  return {id:names[m[1]]};
}
