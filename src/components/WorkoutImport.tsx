import { useState } from "react";
import { coachMotionFor } from "@/data/coach-identity";
import { validateImport, mediaCandidateKey, type ImportedDraft } from "@/v2/workout-import.mjs";

export function WorkoutImport() {
  const [draft,setDraft]=useState<ImportedDraft|null>(null);
  const [error,setError]=useState("");
  const [mode,setMode]=useState<"standard"|"recovery">("standard");
  const [busy,setBusy]=useState(false);
  async function load(file:File|undefined) {
    if(!file)return;
    setError("");setDraft(null);setBusy(true);
    try {
      if(file.size>2_000_000)throw Error("Choose an extracted FLEX JSON file under 2 MB.");
      if(!/\.json$/i.test(file.name))throw Error("Image/PDF extraction is not connected yet. Use the FLEX JSON export from the extraction step.");
      setDraft(validateImport(JSON.parse(await file.text())));
    }catch(err){setError(err instanceof Error?err.message:"Import failed.");}
    finally{setBusy(false);}
  }
  function download(){
    if(!draft)return;
    const blob=new Blob([JSON.stringify(draft.source,null,2)],{type:"application/json"});
    const url=URL.createObjectURL(blob);
    const a=document.createElement("a");a.href=url;a.download="m3-flex-import-draft.json";a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
  }
  return <section className="mt-5 rounded-2xl border border-primary/30 bg-card p-4" data-testid="flex-workout-import">
    <h2 className="text-lg font-bold">Import workout</h2>
    <p className="mt-1 text-sm text-muted-foreground">Load your extracted FLEX JSON to review every exercise. Screenshot/PDF extraction and automatic video generation are not connected yet. No paid rendering is started.</p>
    <label className="mt-3 block text-sm font-semibold">Choose extracted workout file
      <input type="file" accept=".json,application/json" disabled={busy} className="mt-2 block w-full text-sm" onChange={e=>{const file=e.currentTarget.files?.[0];e.currentTarget.value="";void load(file);}}/>
    </label>
    {error&&<p role="alert" className="mt-3 text-sm text-destructive">{error}</p>}
    {draft&&<div className="mt-4 space-y-3">
      <p role="status" className="font-bold">{draft.workouts} workouts · {draft.exercises} exercises · {draft.sets} sets</p>
      <div className="grid grid-cols-2 gap-2">
        <button type="button" aria-pressed={mode==="standard"} onClick={()=>setMode("standard")} className="rounded-xl border p-3 text-sm">Standard</button>
        <button type="button" aria-pressed={mode==="recovery"} onClick={()=>setMode("recovery")} className="rounded-xl border p-3 text-sm">Recovery review</button>
      </div>
      {mode==="recovery"&&<p className="text-sm">Recovery adaptations require separate equipment, media and clinician clearance. Original movements are preserved; none are enabled by this import.</p>}
      {draft.source.workouts.map(w=><div key={w.id} className="rounded-xl border p-3"><h3 className="font-bold">{w.name}</h3>{w.exercises.map(e=>{
        const key=mediaCandidateKey(e);const media=key?coachMotionFor(key):undefined;
        return <div key={e.id} className="mt-3 border-t pt-3"><p className="font-semibold">{e.sets} × {e.source_label}</p>
          <p className="text-xs text-muted-foreground">{e.reps==null?"Reps not supplied":"Reps: "+JSON.stringify(e.reps)} · {e.rest_seconds==null?"Rest not supplied":e.rest_seconds+"s rest"}</p>
          <p className="mt-1 text-xs">{mode==="recovery"?"Recovery variant not cleared":media?"Existing avatar motion candidate — exact setup and Marcus review required":"Exact avatar media pending"}</p>
          {mode==="standard"&&media?.poster&&<img src={media.poster} alt="Existing movement candidate, not an approved session" className="mt-2 h-20 rounded object-contain"/>}
          {mode==="standard"&&media&&<details className="mt-2"><summary className="text-sm">Inspect existing motion candidate (muted)</summary><video src={media.url} muted controls playsInline preload="none" className="mt-2 max-h-64 w-full"/></details>}
        </div>;
      })}</div>)}
      <button type="button" onClick={download} className="w-full rounded-xl border p-3 font-semibold">Export draft</button>
      <p className="text-xs text-muted-foreground">Coach session unavailable: prescription, exact equipment, voice and movement approval required. Source approval fields never unlock playback.</p>
    </div>}
  </section>;
}
