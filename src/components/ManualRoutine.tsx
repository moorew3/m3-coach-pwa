import { useEffect, useRef, useState } from "react";
import { seekableExerciseVideoUrl } from "@/lib/exercise-video-url";
import { REST_PRESETS, readManualRest, restRemaining, restStatus, startRest, pauseRest, resumeRest, extendRest, clearRest, pairJustCompleted, type ManualRest } from "@/v2/manual-rest";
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
const PICTURES:Record<string,{files:string[];source:string[]}>={
 "butterfly":{files:["butterfly-start.png","butterfly-finish.png"],source:["Butterfly-machine-2.png","Butterfly-machine-1.png"]},
 "seated-cable-crunch":{files:["crunch-start.gif","crunch-finish.gif"],source:["Seated-ab-crunch-1.gif","Seated-ab-crunch-2.gif"]}
};
function PicturePair({move}:{move:Move}){
 const pics=PICTURES[move.id];
 if(!pics)return null;
 return <figure className="mt-2 rounded-xl bg-white p-2 text-slate-900" data-testid={"manual-pictures-"+move.id}>
  <div className="grid grid-cols-2 gap-2">{pics.files.map((file,i)=><div key={file} className="text-center">
   <a href={"/media/manual-guides/"+file} target="_blank" rel="noreferrer" aria-label={move.name+(i===0?" start":" finish")+" full-size illustration"}>
    <img src={"/media/manual-guides/"+file} alt={move.name+(i===0?" starting position":" finishing position")} className="h-36 w-full object-contain sm:h-44" loading="eager"/>
   </a><p className="mt-1 text-xs font-bold">{i===0?"Start":"Finish"}</p>
  </div>)}</div>
  <p className="mt-1 text-[10px]">Everkinetic · <a className="underline" href="https://creativecommons.org/licenses/by-sa/3.0/" target="_blank" rel="noreferrer">CC BY-SA 3.0</a> · {pics.source.map((name,i)=><a key={name} className="ml-1 underline" href={"https://commons.wikimedia.org/wiki/File:"+name} target="_blank" rel="noreferrer">Source {i+1}</a>)} · General reference, not Flex or an injury adaptation.</p>
 </figure>;
}

function Reference({m,active,onToggle}:{m:Move;active:boolean;onToggle:()=>void}){
  const ex=lookup(m);
  const approved=approvedCoachMedia(ex), recovered=recoveredMotionFor(ex);
  const candidate=originalMovementCycleHold(ex.motionKey)?undefined:sessionDemoPreview(ex);
  const raw=approved?.url??recovered?.url??candidate?.url;
  const url=seekableExerciseVideoUrl(raw);
  const [failed,setFailed]=useState(false);
  const [attempt,setAttempt]=useState(0);
  const [ready,setReady]=useState(false);
  useEffect(()=>{setFailed(false);setReady(false);},[active,url,attempt]);
  if(PICTURES[m.id])return null;
  if(!url)return <p className="mt-2 text-xs text-white/65">Exact visual pending.</p>;
  const poster="/media/manual-guides/"+m.id+".jpg";
  return <div className="mt-2" data-testid={"manual-clip-"+m.id}>
    {!active?<button type="button" onClick={onToggle} className="flex w-full items-center gap-3 rounded-xl border border-white/15 bg-black/30 p-2 text-left" aria-label={"Play "+m.name+" demonstration"}>
      <img src={poster} className="h-28 w-24 shrink-0 rounded-lg object-contain" alt={m.name+" frame from the existing demonstration"} loading="lazy"/>
      <div><p className="text-sm font-bold text-cyan-100">▶ Play demonstration</p><p className="mt-1 text-xs text-white/65">{approved?"Existing approved clip":recovered?"Existing athlete reference":"Review-only reference"}</p></div>
    </button>:<div className="rounded-xl border border-cyan-300/30 bg-black p-2">
      <video key={url+":"+attempt} className="mx-auto block max-h-[55vh] w-full rounded-lg bg-black object-contain" src={attempt>0?url+(url.includes("?")?"&":"?")+"retry="+attempt:url} poster={poster} preload="auto" autoPlay muted playsInline controls aria-label={m.name+" movement reference"} onCanPlay={()=>{setReady(true);setFailed(false);}} onError={()=>{setFailed(true);setReady(false);}}/>
      {failed?<p role="alert" className="mt-1 text-xs text-rose-200">The clip could not load. Retry or open it separately.</p>:<p className="mt-1 text-xs text-white/65">{ready?"Use the video controls to play, pause or seek.":"Loading clip… tap the video play control if needed."}</p>}
      <div className="mt-2 flex flex-wrap gap-2">
        <button type="button" className={btn} onClick={()=>{setFailed(false);setReady(false);setAttempt(a=>a+1);}}>Retry clip</button>
        <button type="button" className={btn} onClick={onToggle}>Close clip</button>
        <a href={url} target="_blank" rel="noreferrer" className={btn+" inline-flex items-center"}>Open video separately</a>
      </div>
    </div>}
    {candidate?.credit&&<p className="mt-1 text-[10px] text-white/60"><a href={candidate.creditUrl} target="_blank" rel="noreferrer" className="underline">{candidate.credit}</a></p>}
  </div>;
}
export function ManualRoutine({permitted}:{permitted:boolean}){
 const [draft,setDraft]=useState<Draft|null>(null);
 const [error,setError]=useState("");
 const [notice,setNotice]=useState("");
 const [previous,setPrevious]=useState<WorkoutLog[]>([]);
 const [open,setOpen]=useState(false);
 const [activeClip,setActiveClip]=useState<string|null>(null);
 const toggleClip=(id:string)=>setActiveClip(old=>old===id?null:id);
 useEffect(()=>{setActiveClip(null);},[open,draft?.mode,draft?.id]);
 const [now,setNow]=useState(0);
 const expiredAlert=useRef<number|null>(null);
 const rest=readManualRest(draft?.rest);
 const status=restStatus(rest,now);
 const remaining=Math.ceil(restRemaining(rest,now)/1000);
 useEffect(()=>{if(!open||rest.deadline===null)return;const tick=()=>setNow(Date.now());tick();const interval=window.setInterval(tick,250);document.addEventListener("visibilitychange",tick);return()=>{window.clearInterval(interval);document.removeEventListener("visibilitychange",tick);};},[open,rest.deadline]);
 useEffect(()=>{if(open&&status==="complete"&&rest.deadline!==null&&expiredAlert.current!==rest.deadline){expiredAlert.current=rest.deadline;if(document.visibilityState==="visible"&&typeof navigator.vibrate==="function"){try{navigator.vibrate([150,80,150]);}catch{/* visual alert still available */}}}},[open,status,rest.deadline]);
 useEffect(()=>{try{
   const raw=localStorage.getItem(KEY);
   const saved=raw?JSON.parse(raw):null;
   if(saved&&(!saved.id||!saved.day||!["strength","cardio"].includes(saved.mode)||typeof saved.entries!=="object"||!saved.entries||typeof saved.minutes!=="string"||typeof saved.walkMinutes!=="string"||typeof saved.notes!=="string"||Object.values(saved.entries).some((e: unknown)=>!e||typeof e!=="object"||typeof (e as Entry).reps!=="string"||typeof (e as Entry).lbs!=="string"||typeof (e as Entry).done!=="boolean")))throw Error("Draft invalid");
   setNow(Date.now());setDraft(saved??blank("strength"));setPrevious(readWorkoutLogs(localStorage));
 }catch{setError("Saved tracker or history is unavailable; no existing data overwritten.");}},[]);
 function change(next:Draft){try{localStorage.setItem(KEY,JSON.stringify(next));setDraft(next);setError("");}catch{setError("Draft could not be saved on this device.");}}
 function updateRest(action:(r:ManualRest,t:number)=>ManualRest){if(!draft)return;const t=Date.now();setNow(t);change({...draft,rest:action(readManualRest(draft.rest),t)});}
 function newDraft(mode:Mode){return {...blank(mode),rest:clearRest(rest)};}
 function edit(key:string,p:Partial<Entry>){if(!draft)return;const entries={...draft.entries,[key]:{...(draft.entries[key]??{reps:"",lbs:"",done:false}),...p}};let nextRest=rest;
  if(p.done===true&&rest.auto&&draft.day===dayKey()){
   const [id,index]=key.split(":");const group=draft.mode==="strength"?groups.find(g=>g.moves.some(m=>m.id===id)):undefined;
   const keys=(group?.moves??[{id}]).map(m=>m.id+":"+index);const t=Date.now(),phase=restStatus(rest,t);
   if(pairJustCompleted(keys,draft.entries,entries)&&(phase==="idle"||phase==="complete")){nextRest=startRest(rest,t);setNow(t);}
  }change({...draft,entries,rest:nextRest});}
 function finish(){
   if(!draft)return;
   try{
      const existing=readWorkoutLogs(localStorage);
      if(existing.some(l=>l.id===draft.id&&l.ended)){setNotice("This session is already saved. Open Progress for edits.");return;}
      const moves=draft.mode==="strength"?strength:[{...abs,sets:2}];
      const log=manualWorkoutLog(draft,moves,draft.mode==="strength"?strength.reduce((n,m)=>n+m.sets,0):3);
      saveWorkoutLog(localStorage,log);
      setPrevious(readWorkoutLogs(localStorage));setNotice("Saved to Flex Progress on this device. Unchecked sets were not recorded.");
      change(newDraft(draft.mode));
   }catch(e){setError(e instanceof Error?e.message:"Unable to save history. No records were replaced.");}
 }
 function renderMove(m:Move){const recent=previous.flatMap(l=>effectiveSets(l)).find(s=>s.exerciseId===m.id&&s.reps!==null&&s.actualLbs!==null);
 return <div key={m.id} className={card}><div className="flex gap-3 items-start"><div className="min-w-0 flex-1"><h4 className="text-sm font-black">{m.name}</h4><p className="text-xs text-cyan-200">{m.sets} × {m.reps}</p>{recent&&<p className="mt-2 text-xs text-white/75">Last recorded: {recent.actualLbs} lb × {recent.reps}</p>}</div></div><PicturePair move={m}/><Reference m={m} active={activeClip===m.id} onToggle={()=>toggleClip(m.id)}/>
 <div className="mt-3 space-y-2">{Array.from({length:m.sets},(_,i)=>{const key=m.id+":"+i,entry=draft?.entries[key]??{reps:"",lbs:"",done:false};return <div className="grid grid-cols-[30px_1fr_1fr_44px] gap-2 items-center" key={key}>
 <span className="text-xs text-white/65">{i+1}</span><label className="text-[10px] text-white/75">Reps<input aria-label={m.name+" set "+(i+1)+" actual reps"} type="number" min="1" step="1" value={entry.reps} onChange={e=>edit(key,{reps:e.target.value,done:false})} className={input}/></label>
 <label className="text-[10px] text-white/75">lb<input aria-label={m.name+" set "+(i+1)+" actual pounds"} type="number" min="0" step="any" value={entry.lbs} onChange={e=>edit(key,{lbs:e.target.value,done:false})} className={input}/></label>
 <label className="text-[10px] text-white/75">Done<input type="checkbox" aria-label={m.name+" set "+(i+1)+" completed"} checked={entry.done} onChange={e=>edit(key,{done:e.target.checked})} className="mt-1 block h-7 w-7 accent-cyan-400"/></label></div>})}</div></div>}
 return <section data-testid="manual-routine" className="mt-3 rounded-2xl border border-cyan-300/40 bg-[#111820] p-3">
 <button className="w-full text-left min-h-11 font-black text-cyan-100" type="button" aria-expanded={open} onClick={()=>setOpen(v=>!v)}>My full-body workout · visual tracker {open?"−":"+"}</button>
 {!open?<p className="text-xs text-white/65">35–40 minute strength cycle or treadmill + abs. Record actual sets in your existing Flex history.</p>:
 <div className="space-y-3"><p className="text-xs text-white/75">Manual record of work you actually performed. No automatic coaching, starts, medical clearance, or completion claims. {permitted?"Keep within your current clinical limits.":"Movement permission is not established for this full routine; review only and record previously cleared, completed activity. Do not perform restricted movement."} Stop for pain or concerning symptoms.</p>
 {error&&<p role="alert" className="text-sm text-rose-300">{error}</p>}{notice&&<p role="status" className="text-sm text-cyan-200">{notice}</p>}
 {draft&&<><div className="flex gap-2"><button className={btn} disabled={draft.mode==="strength"} onClick={()=>{if(Object.values(draft.entries).some(e=>e.reps||e.lbs||e.done)||draft.walkMinutes||draft.minutes){setError("Save the current session before changing day type.");return;}change(newDraft("strength"));}}>Strength</button><button className={btn} disabled={draft.mode==="cardio"} onClick={()=>{if(Object.values(draft.entries).some(e=>e.reps||e.lbs||e.done)||draft.walkMinutes||draft.minutes){setError("Save the current session before changing day type.");return;}change(newDraft("cardio"));}}>Treadmill + abs</button></div>
 <div data-testid="manual-rest-timer" className="sticky top-0 z-10 rounded-xl border border-cyan-300/50 bg-[#0a1720] p-3 shadow-lg">
 <div className="flex flex-wrap items-center justify-between gap-2"><div><h3 className="text-xs font-bold uppercase tracking-wide text-cyan-200">Rest timer</h3><div data-testid="manual-rest-countdown" className="text-3xl font-black tabular-nums text-white" aria-label="Rest time remaining">{Math.floor((status==="idle"?rest.preset:remaining)/60)}:{String((status==="idle"?rest.preset:remaining)%60).padStart(2,"0")}</div></div>
 <div className="flex flex-wrap gap-1">{status==="running"?<button className={btn} onClick={()=>updateRest(pauseRest)}>Pause</button>:status==="paused"?<button className={btn} onClick={()=>updateRest(resumeRest)}>Resume</button>:<button className={btn} onClick={()=>updateRest(startRest)}>Start rest</button>}
 {status!=="idle"&&<button className={btn} onClick={()=>updateRest(extendRest)}>+15 sec</button>}{status!=="idle"&&<button className={btn} onClick={()=>updateRest(clearRest)}>Reset</button>}</div></div>
 <div className="mt-2 flex flex-wrap items-center gap-2"><label className="text-xs text-white/80">Next rest <select aria-label="Rest length" className="ml-1 min-h-9 rounded-lg bg-[#080b0f] px-2 text-white" value={rest.preset} onChange={e=>updateRest(r=>({...r,preset:Number(e.target.value)}))}>{REST_PRESETS.map(n=><option value={n} key={n}>{n} sec</option>)}</select></label>
 <label className="flex items-center gap-1 text-xs text-white/80"><input type="checkbox" aria-label="Auto-start rest after completed round" checked={rest.auto} onChange={e=>updateRest(r=>({...r,auto:e.target.checked}))} className="h-5 w-5 accent-cyan-400"/> Auto after round</label></div>
 <p data-testid="manual-rest-status" role="status" className={"mt-1 text-xs "+(status==="complete"?"font-bold text-emerald-300":"text-white/65")}>{status==="complete"?"Rest complete — take longer if needed.":status==="running"?"Resting…":status==="paused"?"Rest paused.":"Start manually or after both paired sets / a solo set."}</p>
</div>
 <p className="text-sm font-bold">{draft.day} · {Object.values(draft.entries).filter(e=>e.done).length} strength sets checked</p>
 <label className="block text-xs text-white/75">Workout date<input className={input} type="date" aria-label="Manual workout date" value={draft.day} onChange={e=>change({...draft,day:e.target.value})}/></label>
 {draft.mode==="strength"?<><p className="text-xs text-white/75">Plan: 4 min warm-up, six blocks, 2 min cool-down. Alternate paired moves each round; rest 30–45 seconds after a pair or longer as needed. 38 min is an estimate, do not rush. Stop or omit sets rather than forcing the clock.</p>{groups.map(g=><div key={g.title}><h3 className="my-2 text-sm font-black text-cyan-200">{g.title} · {g.time}</h3><div className="grid gap-2 md:grid-cols-2">{g.moves.map(renderMove)}</div></div>)}</>:<><div className={card}><div className="flex gap-3"><div><h3 className="font-bold">Treadmill</h3><p className="text-xs">5 min easy + 20 min brisk + 5 min easy; flat only if cleared.</p></div></div><Reference m={treadmill} active={activeClip===treadmill.id} onToggle={()=>toggleClip(treadmill.id)}/><label className="mt-2 block text-xs">Actual treadmill minutes<input className={input} type="number" aria-label="Actual treadmill minutes" min="0" step="any" value={draft.walkMinutes} onChange={e=>change({...draft,walkMinutes:e.target.value})}/></label></div><p className="text-xs text-white/65">Optional abs, not necessary every day.</p>{renderMove({...abs,sets:2})}</>}
 <label className="block text-xs text-white/75">Actual total minutes<input className={input} type="number" aria-label="Actual total minutes" min="1" step="any" value={draft.minutes} onChange={e=>change({...draft,minutes:e.target.value})}/></label>
 <label className="block text-xs text-white/75">Session notes (optional)<textarea value={draft.notes} maxLength={500} onChange={e=>change({...draft,notes:e.target.value})} className={input}/></label>
 <button type="button" className={btn+" w-full"} onClick={finish}>Save completed workout</button><a href="/progress" className="block text-center text-sm text-cyan-200 underline">Open Flex Progress / history</a>
 </>}</div>}
 </section>
}
