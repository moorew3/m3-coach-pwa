import { useEffect, useState } from "react";
import { Link } from "@tanstack/react-router";

const KEY = "m3-flex:physique-goal:v1";
const AREAS = ["Chest", "Shoulders", "Back", "Arms", "Core", "Thighs", "Calves"] as const;
type Area = (typeof AREAS)[number];
type Goal = { weight: string; bodyFat: string; priorities: Area[]; clearance: "restricted" | "cleared"; image: string };
const EMPTY: Goal = { weight: "", bodyFat: "", priorities: [], clearance: "restricted", image: "" };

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
    image: typeof parsed.image === "string" && /^data:image\/(jpeg|png|webp);base64,/.test(parsed.image) ? parsed.image : "",
  };
}

export function PhysiqueGoal() {
  const [goal, setGoal] = useState<Goal>(EMPTY);
  const [ready, setReady] = useState(false);
  const [status, setStatus] = useState("");
  const [loading, setLoading] = useState(false);
  useEffect(() => {
    try { setGoal(parseGoal(window.localStorage.getItem(KEY))); }
    catch { setStatus("Saved goal could not be read. You can enter a new one."); }
    setReady(true);
  }, []);
  function patch(next: Partial<Goal>) {
    setGoal((previous) => ({ ...previous, ...next }));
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
      window.localStorage.setItem(KEY, JSON.stringify(normalized));
      setGoal(normalized);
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
      <div className="rounded-xl bg-elevated p-3 text-sm">
        <h3 className="font-bold">Training direction</h3>
        <p className="mt-1">{goal.priorities.length ? "Priorities: " + goal.priorities.join(", ") + "." : "Choose the muscle groups you want to develop."} Three nonconsecutive strength days with recovery between sessions are a starting structure. Track reps, loads, measurements and nutrition trends before changing the plan.</p>
        <p className="mt-2">{goal.clearance === "restricted" ? "Use only medically approved movements. Defer lower-body loading, rowing, standing boxing and other restricted movements. This setting does not make existing workouts safe or automatically filter their exercises." : "Reintroduce lower-body work gradually within your clinician's specific limits. Stop if symptoms worsen."}</p>
        <p className="mt-2 text-xs text-muted-foreground">These are guidance preferences only. Your existing workout prescriptions and logs are unchanged.</p>
      </div>
      <button type="button" disabled={!ready || loading} onClick={save} className="tap-target w-full rounded-xl bg-primary text-sm font-bold uppercase text-primary-foreground disabled:opacity-40">Save physique goal</button>
      {status && <p role="status" className="text-sm">{status}</p>}
      <div className="grid grid-cols-2 gap-2">
        <Link to="/nutrition" className="tap-target flex items-center justify-center rounded-xl bg-elevated text-sm font-bold">Nutrition targets</Link>
        <Link to="/progress" className="tap-target flex items-center justify-center rounded-xl bg-elevated text-sm font-bold">Progress tracking</Link>
      </div>
    </section>
  );
}
