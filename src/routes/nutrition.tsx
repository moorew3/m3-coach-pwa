import { createFileRoute, Link } from "@tanstack/react-router";
import { HealthPanel } from "@/components/HealthPanel";
import { useState } from "react";
import { Droplets, Plus, Star, Trash2 } from "lucide-react";
import {
  getNutrition,
  removeFavorite,
  saveFavorite,
  setState,
  todayKey,
  updateNutrition,
  useApp,
  type FoodEntry,
} from "@/lib/store";
import { nutritionCoachSnapshot, reviewFood, foodLogReviewed, waterLogReviewed, previousNutritionDates, validNutritionDate } from "@/lib/nutrition-coach";

export const Route = createFileRoute("/nutrition")({
  head: () => ({
    meta: [
      { title: "Health — M3 Flex" },
      {
        name: "description",
        content:
          "Lightweight calorie, protein, carb, fat, water and bodyweight tracking with training and rest day targets.",
      },
      { property: "og:title", content: "Nutrition — 22-Day Arm Growth Tracker" },
      { property: "og:description", content: "Simple daily macro and water tracking." },
    ],
  }),
  component: Nutrition,
});

const num = (v: string) => Number(v) || 0;

const emptyForm = { name: "", cal: "", protein: "", carbs: "", fat: "" };

function Bar({ label, value, target }: { label: string; value: number; target: number }) {
  const pct = Number.isFinite(target) && target > 0 ? Math.min(100, Math.max(0, (value / target) * 100)) : 0;
  return (
    <div>
      <div className="flex justify-between text-sm">
        <span className="font-semibold">{label}</span>
        <span className="tabular-nums text-muted-foreground">
          {Math.round(value)} logged · {target>0 && Number.isFinite(target) ? target+" saved target" : "No saved target"}
        </span>
      </div>
      <div className="mt-1 h-2 overflow-hidden rounded-full bg-muted">
        <div className="h-full rounded-full bg-primary" style={{ width: `${pct}%` }} />
      </div>
    </div>
  );
}

function Nutrition() {
  const state = useApp();
  const today = todayKey();
  const [selectedDate,setSelectedDate]=useState<string|null>(null);
  const date=selectedDate??today;
  const day = getNutrition(state, date);
  const foodReview = reviewFood(day);
  const totals = foodReview.totals;
  const t = state.targets;
  const calTarget = day.trainingDay ? t.trainingCal : t.restCal;
  const [form, setForm] = useState(emptyForm);
  const [showTargets, setShowTargets] = useState(false);
  const [formError,setFormError]=useState("");
  const pickDate=(value:string)=>{
    if (!validNutritionDate(value) || value>today) return;
    setSelectedDate(value===today?null:value);setForm(emptyForm);setFormError("");
  };
  const coach = nutritionCoachSnapshot(state, date);

  const addEntry = (entry: FoodEntry, alsoFavorite = false) => {
    updateNutrition(date, (n) => ({
      ...n,
      entries: [...n.entries, { ...entry, id: crypto.randomUUID() }],
    }));
    if (alsoFavorite) saveFavorite(entry);
  };

  const submit = (alsoFavorite: boolean) => {
    if (!form.name.trim()) {setFormError("Enter a food name.");return;}
    const fields=[form.cal,form.protein,form.carbs,form.fat];
    if (fields.some(v=>v.trim()!=="" && (!/^\d+(?:\.\d+)?$/.test(v.trim()) || !Number.isFinite(Number(v))))) {setFormError("Enter nonnegative numeric values or leave an unknown value blank.");return;}
    setFormError("");
    addEntry(
      {
        id: "",
        name: form.name.trim(),
        cal: num(form.cal),
        protein: num(form.protein),
        carbs: num(form.carbs),
        fat: num(form.fat),
        ...(fields.some(v=>v.trim()==="")?{unknownMacros:true}:{}),
      },
      alsoFavorite,
    );
    setForm(emptyForm);
  };

  const setTarget = (patch: Partial<typeof t>) =>
    setState((s) => ({ ...s, targets: { ...s.targets, ...patch } }));

  return (
    <main className="px-4 pt-6">
      <h1 className="text-3xl font-bold">Health</h1>
      <p className="mt-1 text-sm text-muted-foreground">Nutrition, hydration and activity</p>
      <div className="mt-4 grid grid-cols-2 gap-2">
        <Link to="/progress" className="tap-target rounded-xl bg-elevated p-3 text-center text-sm font-semibold">Measurements &amp; photos</Link>
        <Link to="/v2" className="tap-target rounded-xl bg-elevated p-3 text-center text-sm font-semibold">Goals &amp; movement permissions</Link>
      </div>
      <details className="surface-card mt-4 rounded-2xl p-4"><summary className="cursor-pointer font-bold">Activity &amp; device data</summary><HealthPanel /></details>
      <h2 className="mt-6 text-xl font-bold">Nutrition &amp; hydration</h2>
      <section className="surface-card mt-3 space-y-3 rounded-2xl p-4" data-testid="nutrition-date-review">
        <div className="flex items-center justify-between gap-3">
          <label className="min-w-0 flex-1 text-sm font-semibold">Saved log date
            <input type="date" aria-label="Nutrition log date" value={date} max={today} onChange={e=>pickDate(e.target.value)} className="tap-target mt-1 w-full rounded-xl border border-input bg-elevated px-3 text-sm"/>
          </label>
          <button type="button" onClick={()=>pickDate(today)} className="tap-target mt-5 rounded-xl bg-elevated px-3 text-sm font-bold">Current log</button>
        </div>
        <p className="text-xs text-muted-foreground">Dates follow the existing saved nutrition calendar (UTC). Older entries stay on their original dates.</p>
        <div className="space-y-1">
          <h3 className="text-xs font-bold uppercase tracking-wide">Previous 7 calendar days</h3>
          {previousNutritionDates(today).map(d=>{
            const old=state.nutrition[d];
            const review=old?reviewFood(old):null;
            const foodLabel=old && foodLogReviewed(old) ? "Food reviewed" : review?.entries ? "Food partial" : "No food logged";
            const waterLabel=old && waterLogReviewed(old) ? "Water reviewed" : old && old.water>0 ? "Water partial" : "No water logged";
            return <button key={d} type="button" aria-pressed={date===d} onClick={()=>pickDate(d)} className="flex min-h-11 w-full items-center justify-between gap-2 rounded-lg bg-elevated px-3 text-left text-xs">
              <span className="font-semibold">{d}</span><span className="text-right text-muted-foreground">{foodLabel} · {waterLabel}</span>
            </button>;
          })}
        </div>
      </section>

      <section
        data-testid="nutrition-coach"
        className={`mt-5 rounded-2xl border p-4 ${coach.concern ? "border-accent/50 bg-accent/5" : "border-primary/30 bg-primary/5"}`}
      >
        <p className="text-[11px] font-black uppercase tracking-widest text-primary">
          Coach view
        </p>
        <h2 className="mt-1 text-lg font-bold">{coach.headline}</h2>
        <p className="mt-1 text-sm text-muted-foreground">{coach.detail}</p>
        <p className="mt-2 text-[11px] text-muted-foreground">
          Based only on your saved records. Partial logs are not treated as complete intake.
        </p>
      </section>

      <section className="surface-card mt-5 space-y-3 rounded-2xl p-4">
        <button
          type="button"
          aria-pressed={day.trainingDay}
          onClick={() => updateNutrition(date, (n) => ({ ...n, trainingDay: !n.trainingDay }))}
          className="tap-target flex w-full items-center justify-between rounded-xl bg-elevated px-4 text-sm font-semibold"
        >
          Training day target
          <span
            className={`rounded-full px-3 py-1 text-xs font-bold uppercase ${
              day.trainingDay
                ? "bg-primary text-primary-foreground"
                : "bg-muted text-muted-foreground"
            }`}
          >
            {day.trainingDay ? "Training" : "Rest"}
          </span>
        </button>
        {foodReview.incomplete && <p role="status" className="text-xs text-muted-foreground">Some food values were left blank. The totals below include known values only.</p>}
        <Bar label="Calories" value={totals.cal} target={calTarget} />
        <Bar label="Protein (g)" value={totals.protein} target={t.protein} />
        <Bar label="Carbs (g)" value={totals.carbs} target={t.carbs} />
        <Bar label="Fat (g)" value={totals.fat} target={t.fat} />
      </section>

      <section className="surface-card mt-5 rounded-2xl p-4">
        <h2 className="flex items-center gap-2 text-lg font-bold uppercase">
          <Droplets className="size-5 text-accent" aria-hidden /> Water
        </h2>
        <p className="mt-1 text-sm text-muted-foreground">
          {day.water} cups logged · {t.water} saved target (8 oz each)
        </p>
        <div className="mt-3 grid grid-cols-3 gap-2">
          <button
            type="button"
            onClick={() =>
              updateNutrition(date, (n) => ({ ...n, water: Math.max(0, n.water - 1) }))
            }
            className="tap-target rounded-xl bg-elevated text-base font-bold"
          >
            −1
          </button>
          <button
            type="button"
            onClick={() => updateNutrition(date, (n) => ({ ...n, water: n.water + 1 }))}
            className="tap-target rounded-xl bg-primary text-base font-bold uppercase text-primary-foreground"
          >
            +1 cup
          </button>
          <button
            type="button"
            onClick={() => updateNutrition(date, (n) => ({ ...n, water: 0 }))}
            className="tap-target rounded-xl bg-elevated text-sm font-bold uppercase"
          >
            Reset
          </button>
        </div>
        <label className="mt-4 block">
          <span className="text-sm text-muted-foreground">Bodyweight ({state.settings.units})</span>
          <input
            inputMode="decimal"
            value={day.bodyweight}
            onChange={(e) => updateNutrition(date, (n) => ({ ...n, bodyweight: e.target.value }))}
            className="tap-target mt-1 w-full rounded-xl border border-input bg-elevated px-3 text-lg"
          />
        </label>
      </section>

      {state.favorites.length > 0 && (
        <section className="surface-card mt-5 rounded-2xl p-4">
          <h2 className="text-lg font-bold uppercase">Quick add favourites</h2>
          <ul className="mt-3 space-y-2">
            {state.favorites.map((f) => (
              <li key={f.id} className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => addEntry(f)}
                  className="tap-target flex flex-1 items-center justify-between rounded-xl bg-elevated px-3 text-left text-sm font-semibold"
                >
                  <span className="truncate">{f.name}</span>
                  <span className="ml-2 shrink-0 text-xs text-muted-foreground">
                    {f.unknownMacros ? "Incomplete values" : `${f.cal} kcal · ${f.protein}p`}
                  </span>
                </button>
                <button
                  type="button"
                  aria-label={`Remove ${f.name} from favourites`}
                  onClick={() => removeFavorite(f.id)}
                  className="tap-target grid w-12 place-items-center rounded-xl bg-elevated text-muted-foreground"
                >
                  <Trash2 className="size-5" />
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}

      <section className="surface-card mt-5 rounded-2xl p-4">
        <h2 className="text-lg font-bold uppercase">Add food · {date}</h2>
        <p className="mt-1 text-xs text-muted-foreground">Leave unknown nutrition values blank; enter zero only when known. An incomplete entry won't count as a reviewed food day.</p>
        <input
          placeholder="Food name"
          aria-label="Food name"
          value={form.name}
          onChange={(e) => setForm((p) => ({ ...p, name: e.target.value }))}
          className="tap-target mt-3 w-full rounded-xl border border-input bg-elevated px-3 text-base"
        />
        <div className="mt-2 grid grid-cols-4 gap-2">
          {(["cal", "protein", "carbs", "fat"] as const).map((k) => (
            <input
              key={k}
              inputMode="decimal"
              placeholder={k === "cal" ? "kcal" : k.slice(0, 4)}
              aria-label={k}
              value={form[k]}
              onChange={(e) => setForm((p) => ({ ...p, [k]: e.target.value }))}
              className="tap-target w-full rounded-xl border border-input bg-elevated px-2 text-center text-base"
            />
          ))}
        </div>
        {formError && <p role="alert" className="mt-2 text-sm text-accent">{formError}</p>}
        <div className="mt-3 grid grid-cols-2 gap-2">
          <button
            type="button"
            onClick={() => submit(false)}
            className="tap-target flex items-center justify-center gap-2 rounded-xl bg-primary text-sm font-bold uppercase text-primary-foreground"
          >
            <Plus className="size-5" /> Add
          </button>
          <button
            type="button"
            onClick={() => submit(true)}
            className="tap-target flex items-center justify-center gap-2 rounded-xl bg-elevated text-sm font-bold uppercase"
          >
            <Star className="size-5" /> Add & save
          </button>
        </div>
      </section>

      <section className="surface-card mt-5 rounded-2xl p-4">
        <h2 className="text-lg font-bold uppercase">Food entries · {date}</h2>
        {day.entries.length === 0 && (
          <p className="mt-2 text-sm text-muted-foreground">Nothing logged yet.</p>
        )}
        <ul className="mt-3 space-y-2">
          {day.entries.map((e) => (
            <li key={e.id} className="flex items-center gap-2 rounded-xl bg-elevated p-3 text-sm">
              <div className="min-w-0 flex-1">
                <p className="truncate font-semibold">{e.name}</p>
                <p className="text-xs text-muted-foreground">
                  {e.unknownMacros ? "Incomplete nutrition values" : `${e.cal} kcal · ${e.protein}p / ${e.carbs}c / ${e.fat}f`}
                </p>
              </div>
              <button
                type="button"
                aria-label={`Remove ${e.name}`}
                onClick={() =>
                  updateNutrition(date, (n) => ({
                    ...n,
                    entries: n.entries.filter((x) => x.id !== e.id),
                  }))
                }
                className="grid size-10 place-items-center rounded-lg bg-card text-muted-foreground"
              >
                <Trash2 className="size-5" />
              </button>
            </li>
          ))}
        </ul>
      </section>

      <section className="surface-card mt-5 space-y-3 rounded-2xl p-4" data-testid="nutrition-log-review">
        <h2 className="text-lg font-bold">Review this log</h2>
        <p className="text-xs text-muted-foreground">Only mark a past log reviewed when you have checked the whole day's records. You can reopen it, and changes to food or water automatically reopen that part of the review.</p>
        {date===today && <p className="text-xs text-muted-foreground">The current date is still in progress. Review it after the day ends.</p>}
        <label className="flex min-h-11 items-center gap-3 rounded-xl bg-elevated p-3 text-sm">
          <input type="checkbox" aria-label="Food log reviewed" checked={foodLogReviewed(day)} disabled={date>=today || !foodReview.canReview} onChange={e=>updateNutrition(date,n=>({...n,foodReviewed:e.target.checked}))} className="size-5"/>
          I checked all food entries and nutrition values for this date
        </label>
        {!foodReview.canReview && <p className="text-xs text-muted-foreground">A reviewed food log needs at least one entry, known values for every entry, and a positive recorded calorie total. To complete an incomplete entry, remove it and add it again with the known values.</p>}
        <label className="flex min-h-11 items-center gap-3 rounded-xl bg-elevated p-3 text-sm">
          <input type="checkbox" aria-label="Water log reviewed" checked={waterLogReviewed(day)} disabled={date>=today || !(Number.isFinite(day.water)&&day.water>0)} onChange={e=>updateNutrition(date,n=>({...n,waterReviewed:e.target.checked}))} className="size-5"/>
          I checked all recorded water cups for this date
        </label>
        <p className="text-xs text-muted-foreground">Review status is about the accuracy of your records, not medical readiness or nutrition adequacy.</p>
      </section>

      <section className="surface-card mt-5 rounded-2xl p-4">
        <button
          type="button"
          onClick={() => setShowTargets((v) => !v)}
          className="tap-target flex w-full items-center justify-between rounded-xl bg-elevated px-4 text-sm font-bold uppercase"
        >
          Daily targets
          <span className="text-xs text-muted-foreground">{showTargets ? "Hide" : "Edit"}</span>
        </button>
        {showTargets && (
          <div className="mt-3 space-y-3">
            {(
              [
                ["trainingCal", "Training day calories"],
                ["restCal", "Rest day calories"],
                ["protein", "Protein (g)"],
                ["carbs", "Carbs (g)"],
                ["fat", "Fat (g)"],
                ["water", "Water (cups)"],
              ] as const
            ).map(([k, label]) => (
              <label key={k} className="block">
                <span className="text-sm text-muted-foreground">{label}</span>
                <input
                  inputMode="numeric"
                  value={String(t[k])}
                  onChange={(e) => setTarget({ [k]: num(e.target.value) })}
                  className="tap-target mt-1 w-full rounded-xl border border-input bg-elevated px-3 text-lg"
                />
              </label>
            ))}
          </div>
        )}
      </section>
    </main>
  );
}