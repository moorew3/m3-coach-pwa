import { useEffect, useState } from "react";
import { correctWorkoutSet, effectiveSets, exerciseRecords, loggedVolume, readWorkoutLogs, trainingFrequency, type WorkoutLog } from "@/v2/workout-log";

type Edit = { workoutId:string; key:string; reps:string; weight:string; note:string };
export function FlexWorkoutHistory() {
  const [logs,setLogs]=useState<WorkoutLog[]>([]);
  const [error,setError]=useState("");
  const [notice,setNotice]=useState("");
  const [edit,setEdit]=useState<Edit|null>(null);
  useEffect(()=>{
    const refresh=()=>{try {setLogs(readWorkoutLogs(window.localStorage));setError("");}catch {setError("Local Flex history is unavailable. Saved records have not been overwritten.");}};
    refresh();
    window.addEventListener("storage",refresh);
    return ()=>window.removeEventListener("storage",refresh);
  },[]);
  const parts=new Intl.DateTimeFormat("en-CA",{timeZone:"America/Denver",year:"numeric",month:"2-digit",day:"2-digit"}).formatToParts(new Date());
  const today=["year","month","day"].map(type=>parts.find(part=>part.type===type)?.value).join("-");
  const frequency=trainingFrequency(logs,today);
  const records=exerciseRecords(logs);
  function exportHistory() {
    const url=URL.createObjectURL(new Blob([JSON.stringify({version:2,workouts:logs,effectiveWorkouts:logs.map(log=>({...log,sets:effectiveSets(log)}))},null,2)],{type:"application/json"}));
    const a=document.createElement("a");a.href=url;a.download="m3-flex-workout-history.json";a.click();window.setTimeout(()=>URL.revokeObjectURL(url),5000);
  }
  function saveCorrection() {
    if(!edit)return;
    try{
      const next=correctWorkoutSet(window.localStorage,edit.workoutId,{key:edit.key,reps:edit.reps.trim()===""?null:Number(edit.reps),actualLbs:edit.weight.trim()===""?null:Number(edit.weight),note:edit.note});
      setLogs(next);setEdit(null);setNotice("Correction saved on this device. Original recorded set retained.");setError("");
    }catch(e){setNotice("");setError(e instanceof Error?e.message:"Unable to save correction.");}
  }
  return <section className="surface-card mt-5 rounded-2xl p-4" data-testid="flex-workout-history">
    <div className="flex flex-wrap items-center justify-between gap-2">
      <h2 className="text-xl font-bold">Flex workout history</h2>
      <button type="button" disabled={!logs.length} onClick={exportHistory} className="min-h-11 rounded-xl border border-input px-3 text-xs font-semibold disabled:opacity-40">Export JSON</button>
    </div>
    <p className="mt-2 text-xs text-muted-foreground">Records are stored on this device. Legacy manual logs remain below. Records and volume use entered actual weights and reps, not the plan.</p>
    {error && <p role="alert" className="mt-3 text-sm text-destructive">{error}</p>}
    {notice && <p role="status" className="mt-3 text-sm">{notice}</p>}
    {!logs.length ? <p className="mt-3 text-sm text-muted-foreground">No recorded Flex sets yet.</p> : <>
      <div className="mt-4 grid grid-cols-2 gap-2">
        <div className="rounded-xl bg-elevated p-3"><p className="text-xs text-muted-foreground">Sessions ended</p><p className="text-xl font-bold">{logs.filter(l=>l.ended).length}</p></div>
        <div className="rounded-xl bg-elevated p-3"><p className="text-xs text-muted-foreground">Known volume (lb × reps)</p><p data-testid="flex-known-volume" className="text-xl font-bold">{Math.round(logs.reduce((n,l)=>n+loggedVolume(l),0)).toLocaleString()}</p></div>
        <div className="rounded-xl bg-elevated p-3"><p className="text-xs text-muted-foreground">Training days · last 7</p><p className="text-xl font-bold">{frequency.days7}</p></div>
        <div className="rounded-xl bg-elevated p-3"><p className="text-xs text-muted-foreground">Training days · last 28</p><p className="text-xl font-bold">{frequency.days28}</p></div>
      </div>
      {records.length>0 && <details className="mt-3 rounded-xl border border-input p-3">
        <summary className="cursor-pointer text-sm font-bold">Personal bests & recent performance</summary>
        <p className="mt-1 text-xs text-muted-foreground">Heaviest recorded set with at least one entered rep; not an estimated max. Results use the weight as logged for each exercise.</p>
        <ul className="mt-2 space-y-2">{records.map(record=><li key={record.exerciseId} className="rounded-lg bg-elevated p-2 text-sm">
          <p className="font-bold">{record.name}</p>
          <p>Best: {record.weight} lb × {record.reps} · {record.day}</p>
          <p className="text-xs text-muted-foreground">Latest recorded: {record.latest.weight} lb × {record.latest.reps} · {record.latest.day}</p>
        </li>)}</ul>
      </details>}
      {logs.map(log=><details key={log.id} className="mt-3 rounded-xl border border-input p-3" data-testid="flex-history-session">
        <summary className="cursor-pointer text-sm font-bold">{log.day} · {log.title}<span className="block text-xs font-normal text-muted-foreground">{log.sets.length}/{log.expectedSets} recorded sets · {log.ended?"Session ended":"In progress"}</span></summary>
        <ul className="mt-2 space-y-2">{effectiveSets(log).map(set=><li key={set.key} className="rounded-lg bg-elevated p-2 text-xs">
          <span className="font-semibold">{set.exerciseName} · Set {set.set}{set.corrected?" · Corrected":""}</span>
          <p className="text-muted-foreground">{set.reps===null?"Reps not entered":set.reps+" recorded reps"} · {set.actualLbs===null?"Actual weight not entered":set.actualLbs+" lb actual"}{set.targetLbs===null?"":" · "+set.targetLbs+" lb target"}</p>
          {set.note && <p className="mt-1 break-words">{set.note}</p>}
          {log.ended && (edit?.workoutId===log.id && edit.key===set.key ? <form className="mt-2 space-y-2" onSubmit={e=>{e.preventDefault();saveCorrection();}}>
            <div className="grid grid-cols-2 gap-2">
              <label>Actual reps<input aria-label="Correct actual reps" type="number" min="0" step="1" value={edit.reps} onChange={e=>setEdit({...edit,reps:e.target.value})} className="mt-1 min-h-11 w-full min-w-0 rounded-lg border border-input bg-card px-2"/></label>
              <label>Actual weight (lb)<input aria-label="Correct actual weight" type="number" min="0" step="any" value={edit.weight} onChange={e=>setEdit({...edit,weight:e.target.value})} className="mt-1 min-h-11 w-full min-w-0 rounded-lg border border-input bg-card px-2"/></label>
            </div>
            <label className="block">Set notes<textarea aria-label="Set notes" maxLength={500} rows={2} value={edit.note} onChange={e=>setEdit({...edit,note:e.target.value})} className="mt-1 w-full rounded-lg border border-input bg-card p-2"/></label>
            <div className="flex flex-wrap gap-2"><button type="submit" className="min-h-11 rounded-lg bg-primary px-3 font-bold text-primary-foreground">Save correction</button><button type="button" className="min-h-11 rounded-lg border border-input px-3" onClick={()=>setEdit(null)}>Cancel</button></div>
          </form> : <button type="button" className="mt-1 min-h-11 rounded-lg border border-input px-3" onClick={()=>{setEdit({workoutId:log.id,key:set.key,reps:set.reps===null?"":String(set.reps),weight:set.actualLbs===null?"":String(set.actualLbs),note:set.note});setNotice("");setError("");}}>Edit set / notes</button>)}
        </li>)}</ul>
      </details>)}
    </>}
  </section>;
}
