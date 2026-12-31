import { useEffect, useState } from "react";
import { approvedCoachMedia } from "@/v2/approved-coach-media";
import { recoveredMotionFor } from "@/v2/recovered-motion-media";
import { sessionDemoPreview } from "@/v2/session-demo-preview";
import { originalMovementCycleHold } from "@/data/movement-cycle-review";
import { effectiveSets, readWorkoutLogs, saveWorkoutLog, type WorkoutLog } from "@/v2/workout-log";
import type { V2Exercise } from "@/v2/types";
import {manualWorkoutLog, type Draft, type Entry, type Mode} from "@/v2/manual-routine-log";

export type Move = {id:string; name:string; motion:string; sets:number; reps:string; target:number; equipment:string[]; ref?:string};
const groups: {title:string; time:string; moves:Move[]}[] = [
  {title:"Chest",time:"6 min",moves:[
    {id:"chest-press",name:"Chest press",motion:"chestPress",sets:3,reps:"8–12",target:10,equipment:["chest press"]},
    {id:"butterfly",name:"Butterflies / pec deck",motion:"pecDeck",sets:3,reps:"10–12",target:10,equipment:["pec deck"],ref:"https://www.skimble.com/exercises/28410-butterfly-also-known-aspec-deck-and-pec-deck-fly-how-to-do-exercise"}]},
  {title:"Back & shoulders",time:"6 min",moves:[
    {id:"seated-row",name:"Seated row",motion:"seatedRow",sets:3,reps:"10–12",target:12,equipment:["cable row"]},
    {id:"lateral-raise",name:"Lateral raise",motion:"lateralRaise",sets:3,reps:"12–15",target:12,equipment:["dumbbells"]}]},
  {title:"Arms",time:"5 min",moves:[
    {id:"curl",name:"Biceps curls",motion:"dumbbellCurl",sets:3,reps:"10–12",target:12,equipment:["dumbbells"]},
    {id:"triceps-pressdown",name:"Rope triceps pressdown",motion:"tricepsPressdown",sets:3,reps:"10–12",target:12,equipment:["cable stack","rope attachment"]}]},
  {title:"Legs · only when cleared",time:"7 min",moves:[
    {id:"leg-press",name:"Leg press",motion:"legPress",sets:3,reps:"10–12",target:12,equipment:["leg press"]},
    {id:"hamstring-curl",name:"Hamstring curl",motion:"hamstringCurl",sets:3,reps:"10–12",target:12,equipment:["leg curl machine"]}]},
  {title:"Core",time:"5 min",moves:[
    {id:"seated-cable-crunch",name:"Seated cable crunch",motion:"seatedCableCrunch",sets:3,reps:"12–15",target:15,equipment:["high pulley","rope attachment","bench"],ref:"https://www.bodytrainer.tv/en/exercise/cable_seated_crunch"}]},
  {title:"Finisher",time:"3 min",moves:[
    {id:"face-pull",name:"Face pull",motion:"facePull",sets:2,reps:"15–20",target:15,equipment:["cable stack","rope attachment"]}]},
];
const treadmill:Move={id:"treadmill-walk",name:"Treadmill walking",motion:"treadmillWalk",sets:1,reps:"30 min",target:0,equipment:["treadmill"]};
const abs=groups[4].moves[0];
const strength=groups.flatMap(g=>g.moves);
const KEY="m3-flex:v2:manual-routine-draft:v1";
const card="rounded-2xl border border-white/10 bg-[#101720] p-3";
const btn="min-h-11 rounded-xl border border-cyan-300/30 bg-cyan-300/10 px-3 text-xs font-bold text-cyan-100 disabled:opacity-40";
const input="min-h-11 w-full min-w-0 rounded-lg border border-white/15 bg-[#080b0f] px-2 text-white";
const dayKey=()=>{const p=new Intl.DateTimeFormat("en-CA",{timeZone:"America/Denver",year:"numeric",month:"2-digit",day:"2-digit"}).formatToParts(new Date());return ["year","month","day"].map(k=>p.find(v=>v.type===k)?.value).join("-");};
function blank(mode:Mode):Draft {return {id:crypto.randomUUID(),day:dayKey(),mode,minutes:"",entries:{},walkMinutes:"",notes:""};}
function lookup(m:Move):V2Exercise {return {id:m.id,name:m.name,motionKey:m.motion,sets:m.sets,reps:m.reps,restSeconds:45,equipment:m.equipment,category:m.id===treadmill.id?"cardio":m.id===abs.id?"core":"strength",cues:[]};}
function Reference({m}:{m:Move}){
  const ex=lookup(m);
  const approved=approvedCoachMedia(ex), recovered=recoveredMotionFor(ex);
  const candidate=originalMovementCycleHold(ex.motionKey)?undefined:sessionDemoPreview(ex);
  const url=approved?.url??recovered?.url??candidate?.url;
  const [failed,setFailed]=useState(false);
  return <div className="shrink-0 w-28 sm:w-36">
    {url&&!failed?<video className="aspect-[4/3] w-full rounded-lg bg-black object-contain" src={url} preload="metadata" muted playsInline controls aria-label={m.name+" movement reference"} onLoadedMetadata={e=>{try{e.currentTarget.currentTime=Math.min(.5,e.currentTarget.duration/2);}catch{/* native first frame */}}} onError={()=>setFailed(true)}/>:<div className="flex aspect-[4/3] w-full items-center justify-center rounded-lg bg-black/30 p-2 text-center text-xs text-white/55">{m.ref?"Picture guide linked below":"Exact visual pending"}</div>}
    {url&&!failed&&<p className="mt-1 text-[10px] text-white/60">{approved?"Existing approved clip":recovered?"Existing athlete reference":"Review-only reference"}</p>}
    {m.ref&&<a href={m.ref} target="_blank" rel="noreferrer" className="mt-1 block text-xs text-cyan-200 underline">Open picture guide</a>}
  </div>;
}
export function ManualRoutine({permitted}:{permitted:boolean}){
 const [draft,setDraft]=useState<Draft|null>(null);
 const [error,setError]=useState("");
 const [notice,setNotice]=useState("");
 const [previous,setPrevious]=useState<WorkoutLog[]>([]);
 const [open,setOpen]=useState(false);
 useEffect(()=>{try{
   const raw=localStorage.getItem(KEY);
   const saved=raw?JSON.parse(raw):null;
   if(saved&&(!saved.id||!saved.day||!["strength","cardio"].includes(saved.mode)||typeof saved.entries!=="object"||!saved.entries||typeof saved.minutes!=="string"||typeof saved.walkMinutes!=="string"||typeof saved.notes!=="string"||Object.values(saved.entries).some((e: unknown)=>!e||typeof e!=="object"||typeof (e as Entry).reps!=="string"||typeof (e as Entry).lbs!=="string"||typeof (e as Entry).done!=="boolean")))throw Error("Draft invalid");
   setDraft(saved??blank("strength"));setPrevious(readWorkoutLogs(localStorage));
 }catch{setError("Saved tracker or history is unavailable; no existing data overwritten.");}},[]);
 function change(next:Draft){try{localStorage.setItem(KEY,JSON.stringify(next));setDraft(next);setError("");}catch{setError("Draft could not be saved on this device.");}}
 function edit(key:string,p:Partial<Entry>){if(!draft)return;change({...draft,entries:{...draft.entries,[key]:{...(draft.entries[key]??{reps:"",lbs:"",done:false}),...p}}});}
 function finish(){
   if(!draft)return;
   try{
      const existing=readWorkoutLogs(localStorage);
      if(existing.some(l=>l.id===draft.id&&l.ended)){setNotice("This session is already saved. Open Progress for edits.");return;}
      const moves=draft.mode==="strength"?strength:[{...abs,sets:2}];
      const log=manualWorkoutLog(draft,moves,draft.mode==="strength"?strength.reduce((n,m)=>n+m.sets,0):3);
      saveWorkoutLog(localStorage,log);
      setPrevious(readWorkoutLogs(localStorage));setNotice("Saved to Flex Progress on this device. Unchecked sets were not recorded.");
      change(blank(draft.mode));
   }catch(e){setError(e instanceof Error?e.message:"Unable to save history. No records were replaced.");}
 }
 function renderMove(m:Move){const recent=previous.flatMap(l=>effectiveSets(l)).find(s=>s.exerciseId===m.id&&s.reps!==null&&s.actualLbs!==null);
 return <div key={m.id} className={card}><div className="flex gap-3 items-start"><Reference m={m}/><div className="min-w-0 flex-1"><h4 className="text-sm font-black">{m.name}</h4><p className="text-xs text-cyan-200">{m.sets} × {m.reps}</p>{recent&&<p className="mt-2 text-xs text-white/75">Last recorded: {recent.actualLbs} lb × {recent.reps}</p>}</div></div>
 <div className="mt-3 space-y-2">{Array.from({length:m.sets},(_,i)=>{const key=m.id+":"+i,entry=draft?.entries[key]??{reps:"",lbs:"",done:false};return <div className="grid grid-cols-[30px_1fr_1fr_44px] gap-2 items-center" key={key}>
 <span className="text-xs text-white/65">{i+1}</span><label className="text-[10px] text-white/75">Reps<input aria-label={m.name+" set "+(i+1)+" actual reps"} type="number" min="1" step="1" value={entry.reps} onChange={e=>edit(key,{reps:e.target.value,done:false})} className={input}/></label>
 <label className="text-[10px] text-white/75">lb<input aria-label={m.name+" set "+(i+1)+" actual pounds"} type="number" min="0" step="any" value={entry.lbs} onChange={e=>edit(key,{lbs:e.target.value,done:false})} className={input}/></label>
 <label className="text-[10px] text-white/75">Done<input type="checkbox" aria-label={m.name+" set "+(i+1)+" completed"} checked={entry.done} onChange={e=>edit(key,{done:e.target.checked})} className="mt-1 block h-7 w-7 accent-cyan-400"/></label></div>})}</div></div>}
 return <section data-testid="manual-routine" className="mt-3 rounded-2xl border border-cyan-300/40 bg-[#111820] p-3">
 <button className="w-full text-left min-h-11 font-black text-cyan-100" type="button" aria-expanded={open} onClick={()=>setOpen(v=>!v)}>My full-body workout · visual tracker {open?"−":"+"}</button>
 {!open?<p className="text-xs text-white/65">35–40 minute strength cycle or treadmill + abs. Record actual sets in your existing Flex history.</p>:
 <div className="space-y-3"><p className="text-xs text-white/75">Manual record of work you actually performed. No automatic coaching, starts, medical clearance, or completion claims. {permitted?"Keep within your current clinical limits.":"Movement permission is not established for this full routine; review only and record previously cleared, completed activity. Do not perform restricted movement."} Stop for pain or concerning symptoms.</p>
 {error&&<p role="alert" className="text-sm text-rose-300">{error}</p>}{notice&&<p role="status" className="text-sm text-cyan-200">{notice}</p>}
 {draft&&<><div className="flex gap-2"><button className={btn} disabled={draft.mode==="strength"} onClick={()=>{if(Object.values(draft.entries).some(e=>e.reps||e.lbs||e.done)||draft.walkMinutes||draft.minutes){setError("Save the current session before changing day type.");return;}change(blank("strength"));}}>Strength</button><button className={btn} disabled={draft.mode==="cardio"} onClick={()=>{if(Object.values(draft.entries).some(e=>e.reps||e.lbs||e.done)||draft.walkMinutes||draft.minutes){setError("Save the current session before changing day type.");return;}change(blank("cardio"));}}>Treadmill + abs</button></div>
 <p className="text-sm font-bold">{draft.day} · {Object.values(draft.entries).filter(e=>e.done).length} strength sets checked</p>
 <label className="block text-xs text-white/75">Workout date<input className={input} type="date" aria-label="Manual workout date" value={draft.day} onChange={e=>change({...draft,day:e.target.value})}/></label>
 {draft.mode==="strength"?<><p className="text-xs text-white/75">Plan: 4 min warm-up, six blocks, 2 min cool-down. Alternate paired moves each round; rest 30–45 seconds after a pair or longer as needed. 38 min is an estimate, do not rush. Stop or omit sets rather than forcing the clock.</p>{groups.map(g=><div key={g.title}><h3 className="my-2 text-sm font-black text-cyan-200">{g.title} · {g.time}</h3><div className="grid gap-2 md:grid-cols-2">{g.moves.map(renderMove)}</div></div>)}</>:<><div className={card}><div className="flex gap-3"><Reference m={treadmill}/><div><h3 className="font-bold">Treadmill</h3><p className="text-xs">5 min easy + 20 min brisk + 5 min easy; flat only if cleared.</p></div></div><label className="mt-2 block text-xs">Actual treadmill minutes<input className={input} type="number" aria-label="Actual treadmill minutes" min="0" step="any" value={draft.walkMinutes} onChange={e=>change({...draft,walkMinutes:e.target.value})}/></label></div><p className="text-xs text-white/65">Optional abs, not necessary every day.</p>{renderMove({...abs,sets:2})}</>}
 <label className="block text-xs text-white/75">Actual total minutes<input className={input} type="number" aria-label="Actual total minutes" min="1" step="any" value={draft.minutes} onChange={e=>change({...draft,minutes:e.target.value})}/></label>
 <label className="block text-xs text-white/75">Session notes (optional)<textarea value={draft.notes} maxLength={500} onChange={e=>change({...draft,notes:e.target.value})} className={input}/></label>
 <button type="button" className={btn+" w-full"} onClick={finish}>Save completed workout</button><a href="/progress" className="block text-center text-sm text-cyan-200 underline">Open Flex Progress / history</a>
 </>}</div>}
 </section>
}
