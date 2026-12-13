import { seekableExerciseVideoUrl } from "@/lib/exercise-video-url";
import { createFileRoute } from "@tanstack/react-router";
import { useMemo, useState } from "react";
import manifest from "@/data/cinematic-preview-manifest.json";

export const Route = createFileRoute("/demo-library")({
  component: DemoLibrary,
  head: () => ({ meta: [{ title: "M3 Flex | Exercise video review library" }] }),
});

function DemoLibrary() {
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
        <h1 className="mt-4 text-3xl font-black">Exercise demonstration library</h1>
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
