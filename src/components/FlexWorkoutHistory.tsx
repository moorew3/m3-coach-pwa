import { useEffect, useState } from "react";
import { loggedVolume, readWorkoutLogs, type WorkoutLog } from "@/v2/workout-log";

export function FlexWorkoutHistory() {
  const [logs,setLogs]=useState<WorkoutLog[]>([]);
  const [error,setError]=useState("");
  useEffect(()=>{try {setLogs(readWorkoutLogs(window.localStorage));}catch {setError("Local Flex history is unavailable. Saved records have not been overwritten.");}},[]);
  function exportHistory() {
    const url=URL.createObjectURL(new Blob([JSON.stringify({version:1,workouts:logs},null,2)],{type:"application/json"}));
    const a=document.createElement("a");a.href=url;a.download="m3-flex-workout-history.json";a.click();window.setTimeout(()=>URL.revokeObjectURL(url),5000);
  }
  return <section className="surface-card mt-5 rounded-2xl p-4" data-testid="flex-workout-history">
    <div className="flex flex-wrap items-center justify-between gap-2">
      <h2 className="text-xl font-bold">Flex workout history</h2>
      <button type="button" disabled={!logs.length} onClick={exportHistory} className="min-h-11 rounded-xl border border-input px-3 text-xs font-semibold disabled:opacity-40">Export JSON</button>
    </div>
    <p className="mt-2 text-xs text-muted-foreground">Recorded sets on this device. Manual legacy logs remain below. Training volume uses only entered actual weights and recorded reps, not the plan.</p>
    {error ? <p role="alert" className="mt-3 text-sm">{error}</p> : !logs.length ? <p className="mt-3 text-sm text-muted-foreground">No recorded Flex sets yet.</p> : <>
      <div className="mt-4 grid grid-cols-2 gap-2">
        <div className="rounded-xl bg-elevated p-3"><p className="text-xs text-muted-foreground">Sessions ended</p><p className="text-xl font-bold">{logs.filter(l=>l.ended).length}</p></div>
        <div className="rounded-xl bg-elevated p-3"><p className="text-xs text-muted-foreground">Known volume (lb × reps)</p><p className="text-xl font-bold">{Math.round(logs.reduce((n,l)=>n+loggedVolume(l),0)).toLocaleString()}</p></div>
      </div>
      {logs.map(log=><details key={log.id} className="mt-3 rounded-xl border border-input p-3">
        <summary className="cursor-pointer text-sm font-bold">{log.day} · {log.title}<span className="block text-xs font-normal text-muted-foreground">{log.sets.length}/{log.expectedSets} recorded sets · {log.ended?"Session ended":"In progress"}</span></summary>
        <ul className="mt-2 space-y-2">{log.sets.map(set=><li key={set.key} className="rounded-lg bg-elevated p-2 text-xs">
          <span className="font-semibold">{set.exerciseName} · Set {set.set}</span>
          <p className="text-muted-foreground">{set.reps===null?"Reps not entered":set.reps+" recorded reps"} · {set.actualLbs===null?"Actual weight not entered":set.actualLbs+" lb actual"}{set.targetLbs===null?"":" · "+set.targetLbs+" lb target"}</p>
        </li>)}</ul>
      </details>)}
    </>}
  </section>;
}
