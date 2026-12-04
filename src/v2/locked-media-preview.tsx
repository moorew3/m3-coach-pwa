import { useState } from "react";
import inventory from "../../approved-recovery-media.json";

const SCENES = [
  { id: "C01-R3", title: "Seated dumbbell shrugs", voice: null },
  { id: "C02", title: "Seated hammer curls", voice: "C02-MARCUS" },
  { id: "C03", title: "Seated front raises", voice: "C03-MARCUS" },
  { id: "C04-R2", title: "Alternating seated dumbbell curls", voice: null },
  { id: "C08-PRESS-R3", title: "Seated INNSTAR chest press", voice: null },
  { id: "C09-PRE-BREATH-R2", title: "Preparation breathing", voice: "C09-MARCUS" },
  { id: "C10-POST-BREATH-R1", title: "Cooldown breathing", voice: "C10-MARCUS" },
] as const;
const asset = (id: string, type: "video" | "audio") =>
  inventory.items.find((item) => item.id === id && item.type === type && item.approvedSource === true);

/** A manual demonstration view only. Exact original posture/equipment are
 * retained. Never substitute these scenes into a different prescribed move. */
export function LockedMediaPreview() {
  const [open, setOpen] = useState(false);
  const [selected, setSelected] = useState<string>(SCENES[0].id);
  const [error, setError] = useState(false);
  const scene = SCENES.find((item) => item.id === selected) ?? SCENES[0];
  const video = asset(scene.id, "video");
  const audio = scene.voice ? asset(scene.voice, "audio") : undefined;
  return (
    <section className="rounded-3xl border border-white/10 bg-white/[.035] p-4" aria-label="Locked Flex demonstrations">
      <button type="button" aria-expanded={open} onClick={() => { setOpen(!open); setError(false); }}
        className="min-h-11 w-full rounded-lg border border-cyan-300/30 px-3 text-sm font-bold">
        {open ? "Close approved demonstrations" : "Watch original approved demonstrations"}
      </button>
      {open && (
        <div className="mt-3 space-y-3">
          <p className="text-xs text-white/65">Seven locked originals, preserved unchanged. These are the original seated variants; the full-body workout library remains separate. Playback does not log any repetitions.</p>
          <label className="block text-xs font-bold">Exercise demonstration
            <select value={scene.id} onChange={(event) => { setSelected(event.target.value); setError(false); }}
              className="mt-2 min-h-11 w-full rounded-lg border border-white/10 bg-[#111920] px-3 text-sm">
              {SCENES.map((item) => <option key={item.id} value={item.id}>{item.title}</option>)}
            </select>
          </label>
          {video && <video key={video.id} src={video.url} controls playsInline preload="none" muted={Boolean(audio)}
            onError={() => setError(true)} className="max-h-[50dvh] w-full rounded-lg bg-black" aria-label={scene.title} />}
          {audio && <div className="space-y-1">
            <p className="text-xs text-white/65">Original separate Marcus recording. Play manually; synchronized lip movement has not been verified.</p>
            <audio key={audio.id} controls preload="none" src={audio.url} className="w-full" onError={() => setError(true)} aria-label="Original Marcus recording" />
          </div>}
          {error && <p role="status" className="text-xs text-amber-200">Original media could not load. No replacement is selected.</p>}
          {video && <a className="text-xs text-cyan-200 underline" href={video.url} target="_blank" rel="noopener noreferrer">Open exact original video</a>}
        </div>
      )}
    </section>
  );
}
