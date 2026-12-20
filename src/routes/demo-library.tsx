import { seekableExerciseVideoUrl } from "@/lib/exercise-video-url";
import { createFileRoute } from "@tanstack/react-router";
import { useMemo, useState } from "react";
import manifest from "@/data/cinematic-preview-manifest.json";
import { COACH_REFERENCE } from "@/data/coach-identity";
import { FLEX_NAME, FLEX_VOICE_NAME } from "@/lib/coach-persona";
import { approvedCoachMedia } from "@/v2/approved-coach-media";
import { recoveredMotionFor } from "@/v2/recovered-motion-media";
import { MARCUS_TRAINER_RECORDINGS } from "@/v2/marcus-trainer-recordings";
import { ORIGINAL_WEEK_WORKOUTS } from "@/v2/original-week-workouts";
import { V2_WORKOUTS } from "@/v2/catalog";
import { LOW_IMPACT_STRENGTH } from "@/v2/low-impact-program";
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
  const current = manifest.items.find(item => item.slug === selected) ?? manifest.items[0];
  const regions = Array.from(new Set(manifest.items.map(item => item.region)));
  return (
    <main className="min-h-dvh bg-[#080b0f] px-4 py-6 text-white">
      <div className="mx-auto max-w-6xl">
        <a href="/v2" className="text-sm font-bold text-cyan-300">← Back to Flex coaching</a>
        <h1 className="mt-4 text-3xl font-black">Exercise videos awaiting review</h1>
        <button type="button" onClick={back} className="mt-3 min-h-11 rounded-xl border border-cyan-300/30 px-4 text-sm font-bold text-cyan-100">Back to reviewed demonstrations</button>
        <p className="mt-2 text-sm text-white/70">{manifest.items.length} cinematic-style candidate videos · Native 720p · Independent demonstrators</p>
        <p role="note" className="mt-4 rounded-xl border border-amber-400/30 bg-amber-400/10 p-3 text-sm text-amber-100">Review only. These videos have not been approved for exercise technique, injury adaptations or final cinematic quality. They do not change your workouts. Do not follow an unreviewed video as a prescription.</p>
        <div className="mt-5 grid gap-5 lg:grid-cols-[minmax(0,1fr)_320px]">
          <section className="self-start overflow-hidden rounded-2xl border border-white/10 bg-[#111820]">
            <div className="aspect-video bg-black">
              <video key={current.slug + ":" + retry} src={seekableExerciseVideoUrl("/media/cinematic-preview/" + current.slug + ".mp4")} controls muted playsInline loop preload="metadata" onError={() => setFailed(true)} className="h-full w-full object-contain" aria-label={current.name + " candidate demonstration"} />
            </div>
            <div className="p-4">
              <h2 className="text-xl font-black">{current.name}</h2>
              <p className="mt-2 text-sm text-white/70">{current.equipment.join(", ") || "No equipment"} · {current.seconds}s · 1280 × 720</p>
              {failed && <div role="alert" className="mt-3 text-amber-200">Video unavailable. <button className="underline" onClick={() => {setFailed(false); setRetry(n=>n+1)}}>Retry</button></div>}
              <p className="mt-4 text-xs text-white/55">Publisher-declared CC0 license. <a href={manifest.source} target="_blank" rel="noreferrer" className="underline">Source and license</a>. Flex's approved identity, audio and workout prescriptions remain separate.</p>
            </div>
          </section>
          <section className="rounded-2xl border border-white/10 bg-[#111820] p-3">
            <label className="block text-xs font-bold text-white/75">Search exercises or equipment
              <input value={query} onChange={event=>setQuery(event.target.value)} placeholder="e.g. cable row" className="mt-1 w-full rounded-xl border border-white/15 bg-black/40 p-3 text-sm" />
            </label>
            <label className="mt-3 block text-xs font-bold text-white/75">Body region
              <select value={region} onChange={event=>setRegion(event.target.value)} className="mt-1 w-full rounded-xl border border-white/15 bg-[#111820] p-3 text-sm">
                <option value="all">All regions</option>
                {regions.map(value=><option key={value} value={value}>{value}</option>)}
              </select>
            </label>
            <p className="mt-3 text-xs text-white/60" role="status">{items.length} matching exercises</p>
            <div className="mt-2 max-h-[55vh] space-y-1 overflow-auto">
              {items.map(item=><button key={item.slug} type="button" aria-pressed={current.slug===item.slug} onClick={()=>{setSelected(item.slug);setFailed(false)}} className={"block min-h-11 w-full rounded-xl px-3 py-2 text-left text-sm "+(current.slug===item.slug?"bg-cyan-300 text-black":"bg-black/25 text-white/85")}>{item.name}</button>)}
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

function DemoLibrary() {
  const [view, setView] = useState<"reviewed" | "candidate">("reviewed");
  return view === "candidate" ? <CandidateLibrary back={()=>setView("reviewed")} /> : <ReviewedLibrary openCandidates={()=>setView("candidate")} />;
}
function ReviewedLibrary({openCandidates}: {openCandidates:()=>void}) {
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
      <a href="/v2" className="text-sm font-bold text-cyan-300">← Back to Flex coaching</a>
      <header className="mt-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex min-w-0 items-center gap-3">
          <img src={COACH_REFERENCE} alt="Flex, your approved personal coach" className="h-16 w-16 shrink-0 rounded-xl border border-cyan-300/25 object-cover object-top" />
          <div><h1 className="text-2xl font-black sm:text-3xl">Exercise demonstrations</h1><p className="mt-1 text-sm text-white/70">{FLEX_NAME} · Coach · {FLEX_VOICE_NAME} voice</p></div>
        </div>
        <button type="button" onClick={openCandidates} className="min-h-11 rounded-xl border border-amber-300/35 px-4 text-sm font-bold text-amber-100">Review candidates ({manifest.items.length})</button>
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
