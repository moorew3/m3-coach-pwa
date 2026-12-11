import { useEffect, useState } from "react";
import { Link } from "@tanstack/react-router";
import { recommendGoalWorkouts } from "@/v2/physique-recommendations";
import { buildGoalSession, supportedMovementOptions } from "@/v2/adaptive-goal-session";
import type { V2Workout } from "@/v2/types";
import { useApp } from "@/lib/store";
import { nutritionCoachSnapshot } from "@/lib/nutrition-coach";

export const PHYSIQUE_GOAL_KEY = "m3-flex:physique-goal:v1";
export const PHYSIQUE_GOAL_CHANGED = "m3-flex:goal-changed";
const AREAS = ["Chest", "Shoulders", "Back", "Arms", "Core", "Thighs", "Calves"] as const;
type Area = (typeof AREAS)[number];
type Goal = { weight: string; bodyFat: string; priorities: Area[]; clearance: "restricted" | "cleared"; image: string; approvedMovements: string[] };
const EMPTY: Goal = { weight: "", bodyFat: "", priorities: [], clearance: "restricted", image: "", approvedMovements: [] };

function parseGoal(raw: string | null): Goal {
  if (!raw) return EMPTY;
  const value: unknown = JSON.parse(raw);
  if (!value || typeof value !== "object" || Array.isArray(value)) return EMPTY;
  const parsed = value as Partial<Goal>;
  return {
    weight: typeof parsed.weight === "string" ? parsed.weight : "",
    bodyFat: typeof parsed.bodyFat === "string" ? parsed.bodyFat : "",
    priorities: AREAS.filter((area) => Array.isArray(parsed.priorities) && parsed.priorities.includes(area)),
    clearance: parsed.clearance === "cleared" ? "cleared" : "restricted",
    approvedMovements: supportedMovementOptions.map(m=>m.id).filter(id=>Array.isArray(parsed.approvedMovements) && parsed.approvedMovements.includes(id)),
    image: typeof parsed.image === "string" && /^data:image\/(jpeg|png|webp);base64,/.test(parsed.image) ? parsed.image : "",
  };
}

export function readSavedPhysiqueGoal(): Goal {
  try { return parseGoal(window.localStorage.getItem(PHYSIQUE_GOAL_KEY)); } catch { return EMPTY; }
}

export function PhysiqueGoal({ onLoadWorkout, onLoadAdaptive, canLoad = true }: { onLoadWorkout?: (id: string) => void; onLoadAdaptive?: (workout: V2Workout) => void; canLoad?: boolean } = {}) {
  const [goal, setGoal] = useState<Goal>(EMPTY);
  const [savedGoal, setSavedGoal] = useState<Goal>(EMPTY);
  const [dirty, setDirty] = useState(false);
  const app = useApp();
  const nutrition = nutritionCoachSnapshot(app);
  const recommendations = recommendGoalWorkouts(savedGoal);
  const [reducedVolume, setReducedVolume] = useState(false);
  const adaptive = buildGoalSession(savedGoal, nutrition.concern || reducedVolume);
  const [ready, setReady] = useState(false);
  const [status, setStatus] = useState("");
  const [loading, setLoading] = useState(false);
  useEffect(() => {
    try { const saved = parseGoal(window.localStorage.getItem(PHYSIQUE_GOAL_KEY)); setGoal(saved); setSavedGoal(saved); }
    catch { setStatus("Saved goal could not be read. You can enter a new one."); }
    setReady(true);
  }, []);
  function patch(next: Partial<Goal>) {
    setGoal((previous) => ({ ...previous, ...next }));
    setDirty(true);
    setStatus("Unsaved changes.");
  }
  function save() {
    if ((goal.weight && (!Number.isFinite(Number(goal.weight)) || Number(goal.weight) <= 0)) ||
        (goal.bodyFat && (!Number.isFinite(Number(goal.bodyFat)) || Number(goal.bodyFat) <= 0 || Number(goal.bodyFat) >= 100))) {
      setStatus("Enter a positive target weight and a body-fat percentage between 0 and 100, or leave them blank.");
      return;
    }
    try {
      const normalized = { ...goal, weight: goal.weight.trim(), bodyFat: goal.bodyFat.trim() };
      window.localStorage.setItem(PHYSIQUE_GOAL_KEY, JSON.stringify(normalized));
      setGoal(normalized);
      setSavedGoal(normalized);
      window.dispatchEvent(new Event(PHYSIQUE_GOAL_CHANGED));
      setDirty(false);
      setStatus("Goal saved on this device.");
    }
    catch { setStatus("Device storage is unavailable or full. Your changes are not saved."); }
  }
  async function readImage(file: File) {
    if (!["image/jpeg", "image/png", "image/webp"].includes(file.type) || file.size > 10_000_000) {
      setStatus("Choose a JPEG, PNG or WebP under 10 MB.");
      return;
    }
    setLoading(true);
    const url = URL.createObjectURL(file);
    try {
      const img = new Image();
      img.src = url;
      await img.decode();
      const scale = Math.min(1, 1000 / Math.max(img.width, img.height));
      const canvas = document.createElement("canvas");
      canvas.width = Math.max(1, Math.round(img.width * scale));
      canvas.height = Math.max(1, Math.round(img.height * scale));
      const ctx = canvas.getContext("2d");
      if (!ctx) throw new Error("Image unavailable");
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
      patch({ image: canvas.toDataURL("image/jpeg", 0.86) });
    } catch { setStatus("This image could not be opened."); }
    finally { URL.revokeObjectURL(url); setLoading(false); }
  }
  return (
    <section data-testid="physique-goal" className="surface-card mt-5 space-y-3 rounded-2xl p-4">
      <h2 className="text-lg font-bold">My physique goal</h2>
      <p className="text-sm text-muted-foreground">Choose your own visual reference and muscle priorities. This is a personal direction, not a guarantee of identical proportions. Your reference and goals stay in this browser and are not sent to Flex's conversation service or cloud sync.</p>
      {goal.image && <img src={goal.image} alt="My physique reference" className="mx-auto max-h-80 w-full rounded-xl object-contain" />}
      <label className="block text-sm font-semibold">Choose reference image
        <input disabled={!ready || loading} type="file" accept="image/jpeg,image/png,image/webp" className="mt-1 block w-full text-xs" onChange={(event) => {
          const file = event.target.files?.[0];
          event.target.value = "";
          if (file) void readImage(file);
        }} />
      </label>
      {goal.image && <button type="button" className="text-sm font-semibold underline" onClick={() => patch({ image: "" })}>Remove reference</button>}
      <div className="grid grid-cols-2 gap-2">
        <label className="text-xs">Target weight (lb, optional)
          <input disabled={!ready} inputMode="decimal" value={goal.weight} onChange={(e) => patch({ weight: e.target.value })} className="tap-target mt-1 w-full rounded-xl border border-input bg-elevated px-3" />
        </label>
        <label className="text-xs">Target body fat % (optional)
          <input disabled={!ready} inputMode="decimal" value={goal.bodyFat} onChange={(e) => patch({ bodyFat: e.target.value })} className="tap-target mt-1 w-full rounded-xl border border-input bg-elevated px-3" />
        </label>
      </div>
      <fieldset disabled={!ready} className="space-y-2">
        <legend className="text-sm font-semibold">Muscle priorities</legend>
        <div className="flex flex-wrap gap-2">
          {AREAS.map((area) => <button key={area} type="button" aria-pressed={goal.priorities.includes(area)} onClick={() => patch({ priorities: goal.priorities.includes(area) ? goal.priorities.filter((a) => a !== area) : [...goal.priorities, area] })} className={"rounded-xl border px-3 py-2 text-sm " + (goal.priorities.includes(area) ? "border-primary bg-primary/20 text-primary" : "border-border bg-elevated")}>{area}</button>)}
        </div>
      </fieldset>
      <label className="block text-sm font-semibold">Lower-body activity
        <select disabled={!ready} value={goal.clearance} onChange={(e) => patch({ clearance: e.target.value === "cleared" ? "cleared" : "restricted" })} className="tap-target mt-1 w-full rounded-xl border border-input bg-elevated px-3">
          <option value="restricted">Restricted / not medically cleared</option>
          <option value="cleared">Cleared by my treating clinician</option>
        </select>
      </label>
      {goal.clearance === "restricted" && <fieldset disabled={!ready} className="space-y-2 rounded-xl border border-border p-3"><legend className="font-bold">Individual clinician-approved movements</legend><p className="text-xs">Select only movements your treating clinician specifically permitted, including the exact seated or supported setup, transfers, resistance and injured-leg position. A video may show a different setup; do not follow it if it conflicts with your restrictions.</p>{supportedMovementOptions.map(item=><label key={item.id} className="flex min-h-11 items-center gap-2 text-sm"><input type="checkbox" checked={goal.approvedMovements.includes(item.id)} onChange={e=>patch({approvedMovements:e.target.checked?[...goal.approvedMovements,item.id]:goal.approvedMovements.filter(id=>id!==item.id)})}/>{item.name}</label>)}</fieldset>}
      <div className="rounded-xl bg-elevated p-3 text-sm">
        <h3 className="font-bold">Training direction</h3>
        <p className="mt-1">{goal.priorities.length ? "Priorities: " + goal.priorities.join(", ") + "." : "Choose the muscle groups you want to develop."} Three nonconsecutive strength days with recovery between sessions are a starting structure. Track reps, loads, measurements and nutrition trends before changing the plan.</p>
        <p className="mt-2">{goal.clearance === "restricted" ? "Use only medically approved movements. Defer lower-body loading, rowing, standing boxing and other restricted movements. The original workouts are unchanged; the personalized-session generator uses only individually approved supported movements." : "Reintroduce lower-body work gradually within your clinician's specific limits. Stop if symptoms worsen."}</p>
        <p className="mt-2 text-xs text-muted-foreground">Recommendations use your saved muscle priorities and current clearance. Your existing workout prescriptions and logs are unchanged.</p>
      </div>
      <button type="button" disabled={!ready || loading} onClick={save} className="tap-target w-full rounded-xl bg-primary text-sm font-bold uppercase text-primary-foreground disabled:opacity-40">Save physique goal</button>
      {status && <p role="status" className="text-sm">{status}</p>}
      <div data-testid="adaptive-goal-session" className="space-y-2 rounded-xl bg-elevated p-3 text-sm"><h3 className="font-bold">Build my personalized session</h3><label className="flex min-h-11 items-center gap-2"><input type="checkbox" checked={reducedVolume} onChange={e=>setReducedVolume(e.target.checked)}/>Reduce volume today (fatigue or recovery)</label>{nutrition.concern && <p>Recent nutrition/recovery signals suggest lower volume. Do not train through pain or illness.</p>}{adaptive ? <><p>{adaptive.exercises.length} movements selected from your saved priorities, with {adaptive.exercises.reduce((n,e)=>n+e.sets,0)} working sets.</p><ol className="list-decimal pl-5">{adaptive.exercises.map(e=><li key={e.id}>{e.name} · {e.sets} × {e.reps} · {e.restSeconds}s rest</li>)}</ol><p className="text-xs">Review every movement and use only the clinician-approved setup and loads. No automatic start or resistance increase.</p>{onLoadAdaptive && <button type="button" disabled={!canLoad || dirty} onClick={()=>onLoadAdaptive(adaptive)} className="min-h-11 w-full rounded-xl bg-primary px-3 font-bold text-primary-foreground disabled:opacity-40">Load personalized session</button>}</> : <p>Save muscle priorities and appropriate clearance or individually approved movements first. No session is generated without an eligible movement.</p>}</div>
      <div data-testid="goal-recommendations" className="space-y-2 rounded-xl bg-elevated p-3 text-sm">
        <h3 className="font-bold">Flex recommendations</h3>
        {dirty && <p>Save your changes to refresh the recommendations.</p>}
        {savedGoal.clearance === "restricted" ? <p>Unrestricted preset recommendations are paused while activity is restricted. Only individually clinician-approved movements may enter a personalized session. Do not select cleared simply to unlock a workout.</p> : recommendations.length === 0 ? <p>Save at least one muscle priority to see matching workouts.</p> : <><p>Choose up to three nonconsecutive training days. Review the whole session and your clinician’s specific limits before starting.</p>{recommendations.map(item => <div key={item.id} className="rounded-xl border border-border p-2"><p className="font-bold">{item.title}</p><p>{item.reason}</p>{onLoadWorkout && <button type="button" disabled={!canLoad || dirty} className="mt-2 rounded-lg border border-primary px-3 py-2 text-primary disabled:opacity-40" onClick={() => onLoadWorkout(item.id)}>Load workout for review</button>}</div>)}</>}
        {!canLoad && <p>Finish or preserve your current session before loading another.</p>}
        {!onLoadWorkout && <Link to="/v2" className="block font-bold text-primary underline">Open Flex to choose a recommendation</Link>}
      </div>
      <div className="rounded-xl bg-elevated p-3 text-sm"><h3 className="font-bold">Nutrition and recovery check</h3><p>{nutrition.headline}. {nutrition.detail}</p><p className="mt-2">Current targets: {app.targets.trainingCal} training-day / {app.targets.restCal} rest-day calories; {app.targets.protein} g protein. Review these against your logged trend and recovery needs before adjusting. Flex does not automatically cut calories from an image or goal weight.</p></div>
      <div className="grid grid-cols-2 gap-2">
        <Link to="/nutrition" className="tap-target flex items-center justify-center rounded-xl bg-elevated text-sm font-bold">Nutrition targets</Link>
        <Link to="/progress" className="tap-target flex items-center justify-center rounded-xl bg-elevated text-sm font-bold">Progress tracking</Link>
      </div>
    </section>
  );
}
