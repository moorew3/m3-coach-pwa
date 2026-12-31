import type { Entry } from "./manual-routine-log";
export const REST_PRESETS=[30,45,60,90,120,180] as const;
export type ManualRest={preset:number;auto:boolean;deadline:number|null;pausedMs:number|null};
export function readManualRest(value:unknown):ManualRest {
 const v=value as Partial<ManualRest>|null|undefined;
 const valid=(x:unknown):x is number=>typeof x==="number"&&Number.isFinite(x)&&x>=0;
 return {preset:REST_PRESETS.some(n=>n===v?.preset)?v!.preset!:45,auto:typeof v?.auto==="boolean"?v.auto:true,
  deadline:valid(v?.deadline)?v!.deadline!:null,pausedMs:valid(v?.pausedMs)?Math.min(v!.pausedMs!,900000):null};
}
export function restRemaining(r:ManualRest,now:number){return Math.max(0,r.pausedMs??(r.deadline===null?0:r.deadline-now));}
export function restStatus(r:ManualRest,now:number):"idle"|"running"|"paused"|"complete"{
 if(r.pausedMs!==null&&r.pausedMs>0)return "paused";
 if(r.deadline!==null)return restRemaining(r,now)>0?"running":"complete";
 return "idle";
}
export function startRest(r:ManualRest,now:number):ManualRest{return {...r,deadline:now+r.preset*1000,pausedMs:null};}
export function pauseRest(r:ManualRest,now:number):ManualRest{return restStatus(r,now)==="running"?{...r,deadline:null,pausedMs:restRemaining(r,now)}:r;}
export function resumeRest(r:ManualRest,now:number):ManualRest{return restStatus(r,now)==="paused"?{...r,deadline:now+restRemaining(r,now),pausedMs:null}:r;}
export function extendRest(r:ManualRest,now:number):ManualRest{
 const state=restStatus(r,now),ms=Math.min(900000,restRemaining(r,now)+15000);
 return state==="paused"?{...r,pausedMs:ms}:state==="running"||state==="complete"?{...r,deadline:now+ms,pausedMs:null}:r;
}
export function clearRest(r:ManualRest):ManualRest{return {...r,deadline:null,pausedMs:null};}
export function validCompleted(e?:Entry){return !!e?.done&&!!e.reps.trim()&&!!e.lbs.trim()&&Number.isSafeInteger(Number(e.reps))&&Number(e.reps)>0&&Number.isFinite(Number(e.lbs))&&Number(e.lbs)>=0;}
export function pairJustCompleted(keys:string[],before:Record<string,Entry>,after:Record<string,Entry>){
 return keys.length>0&&!keys.every(k=>validCompleted(before[k]))&&keys.every(k=>validCompleted(after[k]));
}
