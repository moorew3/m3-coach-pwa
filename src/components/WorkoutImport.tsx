import { useState } from "react";
import { buildProductionPlan, type ProductionPlan } from "@/v2/workout-production.mjs";
import { scanWorkoutScreenshots } from "@/v2/browser-workout-ocr";
import { coachMotionFor } from "@/data/coach-identity";
import { validateImport, mediaCandidateKey, type ImportedDraft } from "@/v2/workout-import.mjs";

export function WorkoutImport() {
  const [draft,setDraft]=useState<ImportedDraft|null>(null);
  const [error,setError]=useState("");
  const [production,setProduction]=useState<ProductionPlan|null>(null);
  const [mode,setMode]=useState<"standard"|"recovery">("standard");
  const [busy,setBusy]=useState(false);
  const [progress,setProgress]=useState("");
  async function load(files:File[]) {
    if(!files.length)return;
    const file=files[0];
    setError("");setDraft(null);setProduction(null);setBusy(true);
    try {
      if(files.length===1&&/\.json$/i.test(file.name)){
        if(file.size>2_000_000)throw Error("Choose an extracted FLEX JSON file under 2 MB.");
        setDraft(validateImport(JSON.parse(await file.text())));
      }else{
        const workouts=await scanWorkoutScreenshots(files,setProgress);
        setDraft(validateImport({schema:"m3-flex-import-draft-v1",workouts}));
      }
    }catch(err){setError(err instanceof Error?err.message:"Import failed.");}
    finally{setBusy(false);setProgress("");}
  }
  function generate(){
    if(!draft)return;
    try{setProduction(buildProductionPlan(draft.source));setError("");}catch(err){setError(err instanceof Error?err.message:"Production planning failed.");}
  }
  function download(){
    if(!draft)return;
    const blob=new Blob([JSON.stringify(production??draft.source,null,2)],{type:"application/json"});
    const url=URL.createObjectURL(blob);
    const a=document.createElement("a");a.href=url;a.download=production?"m3-flex-production-plan.json":"m3-flex-import-draft.json";a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
  }
  return <section className="mt-5 rounded-2xl border border-primary/30 bg-card p-4" data-testid="flex-workout-import">
    <h2 className="text-lg font-bold">Import workout</h2>
    <p className="mt-1 text-sm text-muted-foreground">Choose your workout screenshots or extracted FLEX JSON. Supported dark workout-list screenshots are read locally on your device; review every row against the source. Other layouts, PDFs and automatic video production are not connected yet. No paid rendering is started.</p>
    <label className="mt-3 block text-sm font-semibold">Choose workout screenshots or JSON
      <input type="file" multiple accept=".json,.png,.jpg,.jpeg,.webp,application/json,image/png,image/jpeg,image/webp" disabled={busy} className="mt-2 block w-full text-sm" onChange={e=>{const files=Array.from(e.currentTarget.files??[]);e.currentTarget.value="";void load(files);}}/>
    </label>
    {busy&&<p role="status" className="mt-3 text-sm">{progress||"Reading workout…"}</p>}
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
      <button type="button" onClick={generate} className="w-full rounded-xl bg-primary p-3 font-bold text-primary-foreground">Generate workout production plan</button>
      {production&&<div className="rounded-xl border border-primary/30 p-3" data-testid="flex-production-plan">
        <p className="font-bold">{production.totals.sets} set stages prepared · {production.totals.exercises} exercise scenes</p>
        <p className="text-sm">Locked voice: {production.voice.name}. Full movement renders are not yet produced.</p>
        {production.workouts.map(w=><details key={w.id} className="mt-3"><summary className="font-semibold">{w.name} · production review</summary>{w.scenes.map(s=><div key={s.id} className="mt-2 border-t pt-2 text-sm"><strong>{s.original.source_label}</strong><p>{mode==="standard"?s.standard.shot:s.recovery.reviewNote}</p><p className="text-xs text-muted-foreground">{s.prescription.status} · {s.narration.renderStatus}</p></div>)}</details>)}
        <p className="mt-2 text-xs text-muted-foreground">Draft only. No paid render, automatic exercise clearance or playable session is enabled.</p>
      </div>}
      <button type="button" onClick={download} className="w-full rounded-xl border p-3 font-semibold">{production?"Export production package":"Export draft"}</button>
      <p className="text-xs text-muted-foreground">Check all extracted exercise rows against your original screenshots. Coach session unavailable: prescription, exact equipment, voice and movement approval required. Source approval fields never unlock playback.</p>
    </div>}
  </section>;
}
