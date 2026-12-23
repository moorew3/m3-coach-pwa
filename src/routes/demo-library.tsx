import { seekableExerciseVideoUrl } from "@/lib/exercise-video-url";
import { createFileRoute } from "@tanstack/react-router";
import { useMemo, useState } from "react";
import manifest from "@/data/cinematic-preview-manifest.json";
import { PremiumNav } from "@/components/PremiumNav";
import { COACH_REFERENCE } from "@/data/coach-identity";
import { FLEX_NAME, FLEX_VOICE_NAME } from "@/lib/coach-persona";
import { approvedCoachMedia } from "@/v2/approved-coach-media";
import { recoveredMotionFor } from "@/v2/recovered-motion-media";
import { movementCycleHold, balancedMovementReplacement } from "@/data/movement-cycle-review";
import { MARCUS_TRAINER_RECORDINGS } from "@/v2/marcus-trainer-recordings";
import { ORIGINAL_WEEK_WORKOUTS } from "@/v2/original-week-workouts";
import { V2_WORKOUTS } from "@/v2/catalog";
import { LOW_IMPACT_CARDIO, LOW_IMPACT_STRENGTH } from "@/v2/low-impact-program";
import type { V2Exercise } from "@/v2/types";

export const Route = createFileRoute("/demo-library")({
  component: DemoLibrary,
  head: () => ({ meta: [{ title: "M3 Flex | Exercise demonstrations" }] }),
});

function CandidateLibrary({ back }: { back: () => void }) {
  const [query, setQuery] = useState("");
  const [region, setRegion] = useState("all");
  const [selected, setSelected] = useState(manifest.items[0].slug);
  const [failed, setFailed] = useState(false);
  const [retry, setRetry] = useState(0);
  const items = useMemo(() => manifest.items.filter(item =>
    (region === "all" || item.region === region) &&
    (item.name + " " + item.equipment.join(" ")).toLowerCase().includes(query.trim().toLowerCase())
  ), [query, region]);
  const current = items.find(item => item.slug === selected) ?? items[0];
  const regions = Array.from(new Set(manifest.items.map(item => item.region)));
  return (
    <main className="min-h-dvh bg-[#080b0f] px-4 py-6 text-white">
      <div className="mx-auto max-w-6xl">
        <PremiumNav current="/demo-library" />
        <h1 className="mt-4 text-3xl font-black">Exercise videos awaiting review</h1>
        <button type="button" onClick={back} className="mt-3 min-h-11 rounded-xl border border-cyan-300/30 px-4 text-sm font-bold text-cyan-100">Back to reviewed demonstrations</button>
        <p className="mt-2 text-sm text-white/70">{manifest.items.length} cinematic-style candidate videos · Native 720p · Independent demonstrators</p>
        <p role="note" className="mt-4 rounded-xl border border-amber-400/30 bg-amber-400/10 p-3 text-sm text-amber-100">Review only. These videos have not been approved for exercise technique, injury adaptations or final cinematic quality. They do not change your workouts. Do not follow an unreviewed video as a prescription.</p>
        <div className="mt-5 grid gap-5 lg:grid-cols-[minmax(0,1fr)_320px]">
          <section className="self-start overflow-hidden rounded-2xl border border-white/10 bg-[#111820]">
            {current ? <>
            <div className="aspect-video bg-black">
              <video key={current.slug + ":" + retry} src={seekableExerciseVideoUrl("/media/cinematic-preview/" + current.slug + ".mp4")} controls muted playsInline loop preload="metadata" onError={() => setFailed(true)} className="h-full w-full object-contain" aria-label={current.name + " candidate demonstration"} />
            </div>
            <div className="p-4">
              <h2 className="text-xl font-black">{current.name}</h2>
              <p className="mt-2 text-sm text-white/70">{current.equipment.join(", ") || "No equipment"} · {current.seconds}s · 1280 × 720</p>
              {failed && <div role="alert" className="mt-3 text-amber-200">Video unavailable. <button className="underline" onClick={() => {setFailed(false); setRetry(n=>n+1)}}>Retry</button></div>}
              <p className="mt-4 text-xs text-white/55">Publisher-declared CC0 license. <a href={manifest.source} target="_blank" rel="noreferrer" className="underline">Source and license</a>. Flex's approved identity, audio and workout prescriptions remain separate.</p>
            </div>
            </> : <p className="p-6 text-sm text-white/70">No matching candidate video. Try another exercise or equipment name.</p>}
          </section>
          <section className="rounded-2xl border border-white/10 bg-[#111820] p-3">
            <label className="block text-xs font-bold text-white/75">Search exercises or equipment
              <input value={query} onChange={event=>{setQuery(event.target.value);setFailed(false)}} placeholder="e.g. cable row" className="mt-1 w-full rounded-xl border border-white/15 bg-black/40 p-3 text-sm" />
            </label>
            <label className="mt-3 block text-xs font-bold text-white/75">Body region
              <select value={region} onChange={event=>{setRegion(event.target.value);setFailed(false)}} className="mt-1 w-full rounded-xl border border-white/15 bg-[#111820] p-3 text-sm">
                <option value="all">All regions</option>
                {regions.map(value=><option key={value} value={value}>{value}</option>)}
              </select>
            </label>
            <p className="mt-3 text-xs text-white/60" role="status">{items.length} matching exercises</p>
            <div className="mt-2 max-h-[55vh] space-y-1 overflow-auto">
              {items.map(item=><button key={item.slug} type="button" aria-pressed={current?.slug===item.slug} onClick={()=>{setSelected(item.slug);setFailed(false)}} className={"block min-h-11 w-full rounded-xl px-3 py-2 text-left text-sm "+(current?.slug===item.slug?"bg-cyan-300 text-black":"bg-black/25 text-white/85")}>{item.name}</button>)}
              {!items.length && <p className="p-3 text-sm text-white/60">No matching videos.</p>}
            </div>
          </section>
        </div>
      </div>
    </main>
  );
}


// Use the same audited selectors as the workout player. The library contains
// no private QA media, new approval records, exercise substitutions, or logs.
type ReviewedDemo = { key: string; url: string; role: "flex" | "athlete"; exercise: V2Exercise; search: string; audio?: string };
function reviewedDemonstrations(): ReviewedDemo[] {
  const map = new Map<string, ReviewedDemo>();
  const workouts = [...LOW_IMPACT_STRENGTH, ...V2_WORKOUTS, ...ORIGINAL_WEEK_WORKOUTS];
  for (const workout of workouts) for (const exercise of workout.exercises) {
    const approved = approvedCoachMedia(exercise);
    const independent = recoveredMotionFor(exercise);
    const media = [{ media: approved, role: "flex" as const }, { media: independent, role: "athlete" as const }];
    for (const { media: clip, role } of media) {
      if (!clip || (role === "athlete" && clip.url === approved?.url)) continue;
      const key = role + ":" + clip.url;
      const words = [exercise.name, exercise.motionKey, ...(exercise.equipment ?? []), exercise.category].join(" ");
      const previous = map.get(key);
      if (previous) { previous.search += " " + words; continue; }
      map.set(key, {key, url:clip.url, role, exercise, search:words, audio:MARCUS_TRAINER_RECORDINGS[exercise.motionKey]?.url});
    }
  }
  return [...map.values()].sort((a,b)=>a.exercise.name.localeCompare(b.exercise.name) || a.role.localeCompare(b.role));
}
const REVIEWED = reviewedDemonstrations();

// An exercise may be described in the original program even when the matching
// video has not passed a release gate. Index known exercises without treating
// the instructions as medical clearance or borrowing a similar clip.
function exercisesAwaitingVideo() {
  const missing = new Map<string, V2Exercise>();
  const workouts = [...LOW_IMPACT_STRENGTH, LOW_IMPACT_CARDIO, ...V2_WORKOUTS, ...ORIGINAL_WEEK_WORKOUTS];
  for (const workout of workouts) for (const exercise of [...workout.exercises, ...(workout.circuit ? [workout.circuit.warmup, workout.circuit.cooldown] : [])]) {
    if (!exercise || approvedCoachMedia(exercise) || recoveredMotionFor(exercise)) continue;
    const key = [exercise.motionKey,exercise.name,...(exercise.equipment ?? [])].join(":");
    missing.set(key,exercise);
  }
  return [...missing.values()].sort((a,b)=>a.name.localeCompare(b.name));
}
const AWAITING = exercisesAwaitingVideo();

function awaitingEquipment(exercise: V2Exercise): readonly string[] {
  return exercise.equipment?.length ? exercise.equipment : (movementCycleHold(exercise.motionKey)?.equipment ?? []);
}

function AwaitingLibrary({back}: {back:()=>void}) {
  const [query,setQuery] = useState("");
  const matches = AWAITING.filter(exercise=>query.toLowerCase().trim().split(/\s+/).every(word=>[exercise.name,exercise.motionKey,exercise.category,...awaitingEquipment(exercise)].join(" ").toLowerCase().includes(word)));
  return <main className="min-h-dvh bg-[#080b0f] px-4 py-6 text-white">
    <div className="mx-auto max-w-6xl">
      <PremiumNav current="/demo-library"/>
      <header className="mt-5 flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-black sm:text-3xl">Exercises awaiting video production</h1>
        <button type="button" onClick={back} className="min-h-11 rounded-xl border border-cyan-300/30 px-4 text-sm font-bold text-cyan-100">Back to reviewed demonstrations</button>
      </header>
      <p className="mt-3 text-sm text-white/75">These movements are already in the exercise catalog. Their matching video is not yet verified. Instructions are for reference, not a workout recommendation or injury clearance.</p>
      <label className="mt-5 block text-sm font-bold">Search exercises or equipment<input value={query} onChange={e=>setQuery(e.target.value)} placeholder="e.g. dumbbell, cable, core" className="mt-2 min-h-11 w-full rounded-xl border border-white/15 bg-[#111820] px-3 text-sm"/></label>
      <p role="status" className="mt-3 text-sm text-white/65">{matches.length} matching · {AWAITING.length} awaiting verified video</p>
      <div className="mt-3 grid gap-3 sm:grid-cols-2">
        {matches.map(exercise=><details key={[exercise.motionKey,exercise.name,...(exercise.equipment??[])].join(":")} className="rounded-2xl border border-white/10 bg-[#111820] p-4">
          <summary className="cursor-pointer font-bold">{exercise.name}<span className="mt-1 block text-xs font-normal text-white/65">{awaitingEquipment(exercise).join(", ") || "No equipment specified"} · {movementCycleHold(exercise.motionKey) ? "Needs correction" : "Video pending"}</span></summary>
          {movementCycleHold(exercise.motionKey) && <p className="mt-3 text-sm text-amber-200">{movementCycleHold(exercise.motionKey)?.reason} {movementCycleHold(exercise.motionKey)?.sequence}</p>}
          <ul className="mt-3 space-y-2 text-sm text-white/80">{exercise.cues.map((cue,index)=><li key={index}>• {cue}</li>)}</ul>
        </details>)}
        {!matches.length && <p className="text-sm text-white/70">No matching exercises awaiting video.</p>}
      </div>
    </div>
  </main>;
}

function DemoLibrary() {
  const [view, setView] = useState<"reviewed" | "candidate" | "awaiting">("reviewed");
  return view === "candidate" ? <CandidateLibrary back={()=>setView("reviewed")} /> : view === "awaiting" ? <AwaitingLibrary back={()=>setView("reviewed")}/> : <ReviewedLibrary openCandidates={()=>setView("candidate")} openAwaiting={()=>setView("awaiting")} />;
}
function ReviewedLibrary({openCandidates,openAwaiting}: {openCandidates:()=>void;openAwaiting:()=>void}) {
  const [query,setQuery] = useState("");
  const [role,setRole] = useState<"all" | "flex" | "athlete">("all");
  const [selected,setSelected] = useState(REVIEWED[0]?.key ?? "");
  const [failed,setFailed] = useState(false);
  const [retry,setRetry] = useState(0);
  const matches = useMemo(()=>REVIEWED.filter(d=>(role==="all" || role===d.role) &&
    query.toLowerCase().trim().split(/\s+/).every(word=>d.search.toLowerCase().includes(word))),[query,role]);
  const current=matches.find(d=>d.key===selected) ?? matches[0];
  const roleLabel = (d: ReviewedDemo) => d.role === "flex" ? "Approved Flex clip" : "Reviewed independent athlete";
  return <main className="min-h-dvh bg-[#080b0f] px-4 py-6 text-white">
    <div className="mx-auto max-w-6xl">
      <PremiumNav current="/demo-library" />
      <header className="mt-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex min-w-0 items-center gap-3">
          <img src={COACH_REFERENCE} alt="Flex, your approved personal coach" className="h-16 w-16 shrink-0 rounded-xl border border-cyan-300/25 object-cover object-top" />
          <div><h1 className="text-2xl font-black sm:text-3xl">Exercise demonstrations</h1><p className="mt-1 text-sm text-white/70">{FLEX_NAME} · Coach · {FLEX_VOICE_NAME} voice</p></div>
        </div>
        <div className="flex flex-wrap gap-2">
        <button type="button" onClick={openCandidates} className="min-h-11 rounded-xl border border-amber-300/35 px-4 text-sm font-bold text-amber-100">Review candidates ({manifest.items.length})</button>
        <button type="button" onClick={openAwaiting} className="min-h-11 rounded-xl border border-white/15 px-4 text-sm font-bold text-white/80">Video pending ({AWAITING.length})</button>
        </div>
      </header>
      <p className="mt-4 text-sm text-white/70">Choose a movement to watch its existing demonstration and hear Flex's recorded instructions when available. Browsing does not start or log a workout. Use only the exact movement and setup you are cleared for; clips are not injury-adapted by default.</p>
      <div className="mt-5 grid gap-5 lg:grid-cols-[minmax(0,1fr)_320px]">
        <section className="rounded-2xl border border-white/10 bg-[#111820] p-3 lg:order-2">
          <label className="block text-xs font-bold text-white/75">Search exercises or equipment
            <input value={query} onChange={e=>{setQuery(e.target.value);setFailed(false)}} placeholder="e.g. chest press, cable, curl" className="mt-1 min-h-11 w-full rounded-xl border border-white/15 bg-black/40 px-3 text-sm" />
          </label>
          <label className="mt-3 block text-xs font-bold text-white/75">Demonstrator
            <select value={role} onChange={e=>{setRole(e.target.value as typeof role);setFailed(false)}} className="mt-1 min-h-11 w-full rounded-xl border border-white/15 bg-[#111820] px-3 text-sm">
              <option value="all">All reviewed clips</option><option value="flex">Flex</option><option value="athlete">Independent athletes</option>
            </select>
          </label>
          <p role="status" className="mt-3 text-xs text-white/60">{matches.length} matching demonstrations · {REVIEWED.length} total</p>
          <div className="mt-2 max-h-[43vh] space-y-1 overflow-auto lg:max-h-[65vh]">
            {matches.map(d=><button key={d.key} type="button" aria-pressed={current?.key===d.key} onClick={()=>{setSelected(d.key);setFailed(false)}} className={"block min-h-12 w-full rounded-xl px-3 py-2 text-left text-sm "+(current?.key===d.key?"bg-cyan-300 text-black":"bg-black/25 text-white/85")}><span className="block font-bold">{d.exercise.name}</span><span className="block text-[11px] opacity-75">{roleLabel(d)}</span></button>)}
            {!matches.length && <p className="p-3 text-sm text-white/65">No reviewed video matches. Try another name or browse the separate review candidates.</p>}
          </div>
        </section>
        <section data-testid="reviewed-demo-panel" className="self-start overflow-hidden rounded-2xl border border-white/10 bg-[#111820] lg:order-1">
          {current ? <>
            <div className="aspect-video bg-black">
              <video data-testid="reviewed-demo-video" key={current.key+":"+retry} src={seekableExerciseVideoUrl(current.url)} controls muted playsInline loop preload="metadata" onVolumeChange={e=>{if(!e.currentTarget.muted)e.currentTarget.muted=true}} onError={()=>setFailed(true)} className="h-full w-full object-contain" aria-label={roleLabel(current)+": "+current.exercise.name} />
            </div>
            <div className="p-4">
              <p className="text-xs font-bold text-cyan-200">{roleLabel(current)} · Flex coaching</p>
              <h2 className="mt-1 text-xl font-black">{current.exercise.name}</h2>
              {balancedMovementReplacement(current.exercise.motionKey)?.url === current.url && <p className="mt-1 text-xs text-white/65">AI-generated motion demonstration · complete right/left cycle</p>}
              {failed && <div role="alert" className="mt-3 text-amber-200">Video unavailable. <button className="underline" onClick={()=>{setFailed(false);setRetry(n=>n+1)}}>Retry</button></div>}
              {current.audio ? <div className="mt-4"><p className="mb-2 text-xs font-bold text-white/80">Flex's recorded coaching · Marcus</p><audio key={current.key} controls preload="none" src={current.audio} aria-label="Flex recorded coaching" className="w-full max-w-full" /></div> : <p className="mt-4 text-xs text-white/60">A matching recorded coaching clip is not available for this movement.</p>}
              <ul className="mt-4 space-y-2 text-sm text-white/75">{current.exercise.cues.map((cue,i)=><li key={i}>• {cue}</li>)}</ul>
              <p className="mt-4 text-xs text-white/50">The video is muted so the demonstrator never replaces Flex's voice. Equipment and positioning may differ from another exercise with a similar name.</p>
            </div>
          </> : <p className="p-6 text-sm text-white/70">Select a matching reviewed demonstration.</p>}
        </section>
      </div>
    </div>
  </main>;
}
