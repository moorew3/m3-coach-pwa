/** One identity-gated scene resolver for Coach and Hologram views. */
import recovery from '../data/recovery-scenes.json';
import audioRuntime from '../../approved-recovery-audio-runtime.json';
const localAudio = (source:string|undefined) => source ? audioRuntime.items.find(x=>x.sourceURL===source)?.path : undefined;
import { approvedCoachMedia } from './approved-coach-media';
import { v2SessionReducer, type V2Action } from './session';
import { hasApprovedRealTimeCoach } from './rig-release';
import type { V2Exercise, V2Session } from './types';
export type TrainingScene = {url:string;sceneId:string;label:string;audioUrl?:string;embeddedAudio?:boolean};
/** Only the existing explicit recovery programs may use cast footage.
 * New, custom, weekly and unknown workout IDs are regular by default.
 * Keep this independent from the catalog to avoid circular imports. */
export function workoutFootageLane(id:string):"cast"|"no-cast" {
  return id==="recovery"||id==="A"||id==="B"||["ready-cast-a","ready-cast-b","ready-cast-c"].includes(id)?"cast":"no-cast";
}
const trusted = new Map<string,TrainingScene>();
recovery.forEach((stage,phase)=>stage.items.forEach((item,index)=>{
  const id=item.id ?? `recovery-${phase}-${index}`;
  if ('video' in item && item.video) trusted.set(id,{url:item.video,sceneId:id,label:item.name,audioUrl:localAudio('voice' in item?item.voice:undefined),embeddedAudio:'embedded' in item&&item.embedded===true});
}));
// C13-C23 candidate footage, including C16, remains owner-review only in
// public/recovery-coach/scene-library.js. It is not approved for timed playback.
export const REST_SCENE = trusted.get('C09-PRE-BREATH-R2')!;
export const COOLDOWN_SCENE = trusted.get('C10-POST-BREATH-R1')!;
export function exerciseScene(exercise?:V2Exercise, lane?:"cast"|"no-cast"):TrainingScene|undefined {
  if (!exercise) return;
  if (exercise.sceneId) return lane==="no-cast"?undefined:trusted.get(exercise.sceneId);
  if(lane==="cast" || exercise.motionKey.startsWith("cast-")) return undefined;
  const media=approvedCoachMedia(exercise);
  // A future legacy alias must not reintroduce one of the cast source URLs.
  if(media&&[...trusted.values()].some(scene=>scene.url===media.url))return undefined;
  return media?{url:media.url,sceneId:`canonical:${exercise.motionKey}`,label:exercise.name}:undefined;
}
export function sceneForSession(session:V2Session) {
  const resting=session.phase==='rest'||session.phase==='transition';
  const complete=session.phase==='complete';
  const exercise=session.workout.exercises[session.exerciseIndex];
  // A standing/no-cast workout must never suddenly display the LEFT-CAST
  // recovery video during its rest or completion phase. No approved no-cast
  // breathing film exists; the UI presents the original full-body coach
  // reference at rest without pretending it is an animated demonstration.
  const lane=workoutFootageLane(session.workout.id);
  const noCastIdle = lane==='no-cast' && (resting || complete);
  const media=noCastIdle?undefined:complete?COOLDOWN_SCENE:resting?REST_SCENE:exerciseScene(exercise,lane);
  return {media,role:complete?'cooldown':resting?'rest':exercise?.stageRole??'exercise',
    playing:Boolean(media&&(complete||session.running&&session.phase==='work'||session.running&&resting)),
    missing:!media&&!resting&&!complete};
}
/** Voice-only existing preparation steps remain exact guidance, never unrelated motion. */
export function sceneAudio(exercise?:V2Exercise,lane?:"cast"|"no-cast"): string|undefined {
  if (lane==="no-cast"||!exercise?.sceneId) return;
  // The legacy shoulder-mobility recording is not a reach-specific instruction.
  if (exercise.sceneId==='recovery-0-2') return;
  for(const stage of recovery) for(let index=0;index<stage.items.length;index++){
    const item=stage.items[index];
    if((item.id??`recovery-${recovery.indexOf(stage)}-${index}`)===exercise.sceneId)
      return localAudio('voice' in item?item.voice:undefined);
  }
}

/** The visible session cannot start/count a movement without its matching demo. */
export function trainingSessionReducer(session:V2Session, action:V2Action):V2Session {
  const canDemonstrate=(s:V2Session)=> {
    const e=s.workout.exercises[s.exerciseIndex];
    const lane=workoutFootageLane(s.workout.id);
    return Boolean(exerciseScene(e,lane)||(lane==='no-cast'&&!e?.sceneId&&hasApprovedRealTimeCoach(e?.motionKey)));
  };
  if ((session.phase==='ready'||session.phase==='work') && !canDemonstrate(session)
      && ['start','tick','complete-set'].includes(action.type))
    return session.running?{...session,running:false}:session;
  const next=v2SessionReducer(session,action);
  return next.phase==='work'&&next.running&&!canDemonstrate(next)
    ? {...next,phase:'ready',phaseSecondsLeft:null,running:false}:next;
}
