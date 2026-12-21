import { useEffect, useRef, useState } from "react";
import { Music2, Pause, Play, SkipForward } from "lucide-react";
import { connectWorkoutMusic, recordedCoachSpeaking, unlockRecordedCoachAudio, subscribeRecordedCoachSpeech } from "@/v2/recorded-coach-player";
import { musicGain } from "@/v2/mirror-presentation";

type Track = { name: string; url: string };
/** Private local files; no upload, streaming subscription or separate audio engine. */
export function FlexMusic({ safetyHold = false }: { safetyHold?: boolean }) {
  const audio = useRef<HTMLAudioElement>(null);
  const picker = useRef<HTMLInputElement>(null);
  const graph = useRef<ReturnType<typeof connectWorkoutMusic> | null>(null);
  const tracks = useRef<Track[]>([]);
  const index = useRef(0);
  const volume = useRef(0.55);
  const [level, setLevel] = useState(0.55);
  const [name, setName] = useState("");
  const [playing, setPlaying] = useState(false);
  const [ducked, setDucked] = useState(false);
  const [open, setOpen] = useState(false);
  const [error, setError] = useState("");
  function applyMix() {
    const speaking = recordedCoachSpeaking();
    setDucked(speaking);
    const node = graph.current;
    if (node) node.gain.gain.setTargetAtTime(musicGain(volume.current, speaking), node.context.currentTime, 0.06);
  }
  useEffect(() => {
    const unsubscribe = subscribeRecordedCoachSpeech(applyMix);
    return () => {
      unsubscribe();
      audio.current?.pause();
      graph.current?.source.disconnect();
      graph.current?.gain.disconnect();
      graph.current = null;
      for (const track of tracks.current) URL.revokeObjectURL(track.url);
      tracks.current = [];
    };
  }, []);
  useEffect(() => { if (safetyHold) audio.current?.pause(); }, [safetyHold]);
  function loadTrack(position: number) {
    const element = audio.current;
    const track = tracks.current[position];
    if (!element || !track) return;
    index.current = position;
    element.src = track.url;
    setName(track.name);
  }
  async function playMusic() {
    const element = audio.current;
    if (!element || !tracks.current.length || safetyHold) return;
    setError("");
    try {
      if (!graph.current) graph.current = connectWorkoutMusic(element);
      if (!unlockRecordedCoachAudio()) throw new Error("Audio output is unavailable");
      applyMix();
      await element.play();
    } catch {
      element.pause();
      setError("Music could not play. Check the file and tap Play again.");
    }
  }
  function advance() {
    if (!tracks.current.length) return;
    const wasPlaying = audio.current && (!audio.current.paused || audio.current.ended);
    loadTrack((index.current + 1) % tracks.current.length);
    if (wasPlaying) void playMusic();
  }
  return (
    <div data-testid="flex-music" data-ducked={ducked ? "true" : "false"} className="border-t border-white/10 px-3 py-2">
      <audio ref={audio} data-testid="flex-music-track" preload="metadata" onPlay={() => setPlaying(true)} onPause={() => setPlaying(false)} onEnded={advance} onError={() => setError("This music file could not be decoded.")} />
      <input ref={picker} type="file" accept="audio/*" multiple className="sr-only" aria-label="Choose local music files" onChange={event => {
        const files = Array.from(event.currentTarget.files ?? []);
        event.currentTarget.value = "";
        if (!files.length) return;
        audio.current?.pause();
        for (const track of tracks.current) URL.revokeObjectURL(track.url);
        tracks.current = files.map(file => ({name:file.name, url:URL.createObjectURL(file)}));
        loadTrack(0);
        setError("");
        setOpen(true);
      }}/>
      <div className="flex items-center gap-2">
        <button type="button" onClick={() => setOpen(value => !value)} aria-expanded={open} className="flex min-h-9 min-w-0 flex-1 items-center gap-2 text-left text-xs font-bold text-white/80">
          <Music2 className="size-4 shrink-0" /><span className="truncate">{name || "Music"}</span>
        </button>
        {name && <>
          <button aria-label={playing ? "Pause music" : "Play music"} type="button" disabled={safetyHold} onClick={() => playing ? audio.current?.pause() : void playMusic()} className="grid size-10 place-items-center rounded-lg bg-white/10 disabled:opacity-40">{playing ? <Pause className="size-4"/> : <Play className="size-4"/>}</button>
          <button type="button" aria-label="Next music track" disabled={safetyHold} onClick={advance} className="grid size-10 place-items-center rounded-lg bg-white/10 disabled:opacity-40"><SkipForward className="size-4"/></button>
        </>}
        {playing && ducked && <span className="text-[10px] text-cyan-200">Coach mix</span>}
      </div>
      {open && <div className="mt-2 space-y-2 pb-2">
        <button type="button" onClick={() => picker.current?.click()} className="min-h-10 rounded-lg border border-white/20 px-3 text-xs">Choose music</button>
        <label className="flex items-center gap-3 text-xs text-white/70">Music volume <input aria-label="Music volume" type="range" min="0" max="1" step="0.05" value={level} onChange={event => {
          const next = Number(event.target.value); volume.current = next; setLevel(next); applyMix();
        }} className="min-w-0 flex-1" /></label>
        <p className="text-[11px] text-white/50">Your local files stay on this device. Music lowers while approved Marcus speech plays, then returns to your volume. External music apps depend on device audio support.</p>
      </div>}
      {error && <p role="alert" className="text-xs text-amber-200">{error}</p>}
    </div>
  );
}
