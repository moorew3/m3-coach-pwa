/** One gesture-unlocked output for recorded coaching across every viewpoint. */
type Clip = { url: string; group: string; segment?: readonly [number, number]; waitForEnd: boolean; resolve: (started: boolean) => void };
let context: AudioContext | null = null;
let lastSpeechEnd = 0;
let current: { clip: Clip; source: AudioBufferSourceNode | null } | null = null;
// Explicit device-audio replay uses the very same approved recording, but
// bypasses Web Audio decoding/routing for browsers with silent output.
type NativeClip = { element: HTMLAudioElement; group: string; playing: boolean; watchdog: ReturnType<typeof setTimeout>; resolve: (started: boolean)=>void };
let native: NativeClip | null = null;
const queue: Clip[] = [];
const downloads = new Map<string, Promise<ArrayBuffer>>();
const speechListeners = new Set<() => void>();

function emitSpeechState() {
  speechListeners.forEach((listener) => listener());
}

export function subscribeRecordedCoachSpeech(listener: () => void) {
  speechListeners.add(listener);
  return () => speechListeners.delete(listener);
}

/** True only while a decoded recorded Flex/Marcus clip is actually playing. */
export function recordedCoachSpeaking(): boolean {
  return Boolean(current?.source || native?.playing);
}

function download(url: string) {
  let pending = downloads.get(url);
  if (!pending) {
    pending = fetch(url, { signal: AbortSignal.timeout(15000) }).then(async (response) => {
      if (!response.ok) throw new Error('Coach audio unavailable');
      return response.arrayBuffer();
    });
    downloads.set(url, pending);
    void pending.catch(() => downloads.delete(url));
  }
  return pending;
}

export function preloadRecordedCoachAudio(url: string) {
  if (typeof window !== 'undefined') void download(url).catch(() => undefined);
}

export function unlockRecordedCoachAudio(): boolean {
  if (typeof window === 'undefined') return false;
  const Constructor = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!Constructor) return false;
  try {
    context ??= new Constructor();
    // Called synchronously inside Start; later network completions keep this output.
    void context.resume().catch(() => undefined);
    return true;
  } catch { return false; }
}

async function pump() {
  if (current || native || !queue.length || !context) return;
  const clip = queue.shift()!;
  const playback = { clip, source: null as AudioBufferSourceNode | null };
  current = playback;
  try {
    const bytes = await download(clip.url);
    if (current !== playback) return;
    const buffer = await context.decodeAudioData(bytes.slice(0));
    if (current !== playback) return;
    if (context.state !== 'running') throw new Error('Audio output locked');
    const source = context.createBufferSource();
    source.buffer = buffer;
    source.connect(context.destination);
    playback.source = source;
    source.onended = () => {
      lastSpeechEnd = Date.now();
      source.disconnect();
      if (clip.waitForEnd) clip.resolve(true);
      if (current === playback) {
        current = null;
        emitSpeechState();
        void pump();
      }
    };
    if (clip.segment) source.start(0, clip.segment[0], clip.segment[1] - clip.segment[0]);
    else source.start();
    emitSpeechState();
    if (!clip.waitForEnd) clip.resolve(true);
  } catch {
    if (current === playback) {
      current = null;
      emitSpeechState();
      clip.resolve(false);
      void pump();
    }
  }
}

export function playRecordedCoachAudio(url: string, group: string, segment?: readonly [number, number], waitForEnd = false): Promise<boolean> {
  if (!unlockRecordedCoachAudio()) return Promise.resolve(false);
  return new Promise((resolve) => {
    // Keep the current sentence intact, while bounding stale queued instructions.
    // A deliberately discarded cue is handled; do not fire a fallback voice.
    while (queue.length >= 2) queue.shift()!.resolve(true);
    queue.push({ url, group, segment, waitForEnd, resolve });
    void pump();
  });
}

function finishNative(clip: NativeClip, success: boolean) {
  if (native !== clip) return;
  native = null;
  clearTimeout(clip.watchdog);
  clip.element.onplaying = clip.element.onwaiting = clip.element.onended = clip.element.onerror = clip.element.onpause = null;
  if (clip.playing) lastSpeechEnd = Date.now();
  clip.element.pause();
  clip.element.removeAttribute("src");
  clip.element.load();
  clip.resolve(success);
  emitSpeechState();
  void pump();
}

/** Full approved recording, invoked synchronously by a real replay tap.
 * No alternate voice, no synthesized speech, and no automatic fallback. */
export function playNativeRecordedCoachAudio(url: string, group: string): Promise<boolean> {
  if (typeof window === "undefined" || current || native || queue.length) return Promise.resolve(false);
  return new Promise(resolve => {
    let owned: NativeClip | null = null;
    try {
      const element = new Audio(url);
      element.volume = 1;
      element.muted = false;
      const clip: NativeClip = {element,group,playing:false,resolve,watchdog:setTimeout(() => { if (owned) finishNative(owned,false); },15000)};
      owned = clip;
      native = clip;
      element.onplaying = () => {
        if (native !== clip) return;
        clearTimeout(clip.watchdog);
        clip.playing = true;
        emitSpeechState();
        resolve(true);
      };
      element.onwaiting = () => { if (native === clip) { clip.playing = false; emitSpeechState(); clearTimeout(clip.watchdog); clip.watchdog = setTimeout(() => finishNative(clip,false),15000); } };
      element.onended = () => finishNative(clip,true);
      element.onerror = () => finishNative(clip,false);
      element.onpause = () => finishNative(clip,false);
      // Native HTMLMediaElement.play is called inside the actual tap, not
      // after a fetch or a delayed callback, so device media output can unlock.
      void element.play().catch(() => finishNative(clip,false));
    } catch { if (owned) finishNative(owned,false); else resolve(false); }
  });
}

export function stopRecordedCoachAudio(group: string) {
  for (let i = queue.length - 1; i >= 0; i--) {
    if (queue[i].group === group) queue.splice(i, 1)[0].resolve(true);
  }
  if (native?.group === group) finishNative(native,true);
  if (current?.clip.group === group) {
    const previous = current;
    current = null;
    emitSpeechState();
    // Cancellation is intentional, not a playback failure.
    previous.clip.resolve(true);
    if (previous.source) {
      lastSpeechEnd = Date.now();
      previous.source.onended = null;
      try { previous.source.stop(); previous.source.disconnect(); } catch { /* already ended */ }
    }
    void pump();
  }
}

/** Includes a pending clip load so reminders cannot interrupt its instruction. */
export function recordedCoachAudioBusy(): boolean {
  return current !== null || native !== null;
}

/** Guard speech recognition against the coach and delayed final transcripts. */
export function recordedCoachSpeechActive(): boolean {
  return recordedCoachSpeaking() || Date.now() - lastSpeechEnd < 800;
}

/** Mix user-selected music into the same device output as approved coaching. */
export function connectWorkoutMusic(element: HTMLMediaElement) {
  if (!unlockRecordedCoachAudio() || !context) throw new Error("Audio output is unavailable");
  const source = context.createMediaElementSource(element);
  const gain = context.createGain();
  gain.gain.value = 0;
  source.connect(gain);
  gain.connect(context.destination);
  return { context, source, gain };
}
