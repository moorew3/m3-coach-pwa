/**
 * Browser-native speech fallback. No paid inference or speech API calls.
 * Recorded Marcus assets remain the approved coaching voice.
 */
let replyUtterance: SpeechSynthesisUtterance | null = null;
let replySpeaking = false;
let pendingSpeech = false;
let lastSpeechEnd = 0;
let speechGeneration = 0;
let cancelPending: (() => void) | null = null;
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((listener) => listener());

export function subscribeCoachReplySpeech(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}
export function coachReplySpeaking() { return replySpeaking; }
export function coachReplySpeechActive() {
  return pendingSpeech || replySpeaking || Date.now() - lastSpeechEnd < 850;
}
export function canSpeakCoachReply() {
  return typeof window !== "undefined" &&
    "speechSynthesis" in window &&
    typeof window.SpeechSynthesisUtterance === "function";
}
export function stopCoachReply() {
  speechGeneration += 1;
  const cancel = cancelPending;
  cancelPending = null;
  cancel?.();
  replyUtterance = null;
  pendingSpeech = false;
  if (replySpeaking) {
    replySpeaking = false;
    lastSpeechEnd = Date.now();
    emit();
  }
  if (canSpeakCoachReply()) {
    try { window.speechSynthesis.cancel(); } catch { /* keep training */ }
  }
}

function replyVoice(localOnly = false): SpeechSynthesisVoice | undefined {
  const voices = window.speechSynthesis.getVoices();
  const english = voices.filter(voice => /^en([-_]|$)/i.test(voice.lang) && (!localOnly || voice.localService));
  // Prefer a known installed lower-register voice, not names containing "female".
  return english.find(voice => /\b(male|david|daniel|guy|ryan|george|matthew|aaron|james)\b/i.test(voice.name))
    ?? english.find(voice => /en[-_]US/i.test(voice.lang)) ?? english[0];
}

export type ReplyPlayback = "started" | "unavailable" | "failed" | "cancelled";

// Resolve only on actual start, failure or cancellation. Chrome/Android may
// initially return an empty voice list; allow a short voiceschanged window.
export function speakCoachReplyWhenReady(text: string, localOnly = true): Promise<ReplyPlayback> {
  if (!canSpeakCoachReply() || !text.trim()) return Promise.resolve("unavailable");
  stopCoachReply();
  const token = speechGeneration;
  const synth = window.speechSynthesis;
  return new Promise(resolve => {
    let settled = false;
    let discoveryTimer: number | undefined;
    let startTimer: number | undefined;
    let utterance: SpeechSynthesisUtterance | null = null;
    pendingSpeech = true;
    const clean = () => {
      if (discoveryTimer !== undefined) window.clearTimeout(discoveryTimer);
      if (startTimer !== undefined) window.clearTimeout(startTimer);
      synth.removeEventListener("voiceschanged", tryStart);
    };
    const settle = (result: ReplyPlayback) => {
      if (settled) return;
      settled = true;
      clean();
      if (token === speechGeneration) {
        cancelPending = null;
        pendingSpeech = false;
      }
      resolve(result);
    };
    const failed = () => {
      if (token !== speechGeneration) return;
      replyUtterance = null;
      replySpeaking = false;
      lastSpeechEnd = Date.now();
      emit();
      settle("failed");
    };
    function tryStart() {
      if (token !== speechGeneration || settled || utterance) return;
      try {
        const voice = replyVoice(localOnly);
        if (localOnly && !voice) return;
        clean();
        utterance = new window.SpeechSynthesisUtterance(text.trim().slice(0, 850));
        replyUtterance = utterance;
        utterance.lang = "en-US";
        utterance.rate = 0.96;
        utterance.pitch = 0.90;
        utterance.volume = 1;
        if (voice) utterance.voice = voice;
        utterance.onstart = () => {
          if (token !== speechGeneration || settled) return;
          replySpeaking = true;
          emit();
          settle("started");
        };
        utterance.onend = () => {
          if (token !== speechGeneration) return;
          replyUtterance = null;
          replySpeaking = false;
          lastSpeechEnd = Date.now();
          emit();
          settle("failed");
        };
        utterance.onerror = failed;
        startTimer = window.setTimeout(() => {
          if (token !== speechGeneration || settled) return;
          failed();
          try { synth.cancel(); } catch { /* no-op */ }
        }, 3500);
        synth.speak(utterance);
        if (synth.paused) synth.resume();
      } catch { failed(); }
    }
    cancelPending = () => settle("cancelled");
    synth.addEventListener("voiceschanged", tryStart);
    discoveryTimer = window.setTimeout(() => {
      tryStart();
      if (!utterance) settle("unavailable");
    }, 1200);
    tryStart();
  });
}

/** Legacy synchronous entry point; actual start is tracked separately. */
export function speakCoachReply(text: string, localOnly = false): boolean {
  if (!canSpeakCoachReply() || !text.trim()) return false;
  void speakCoachReplyWhenReady(text, localOnly);
  return true;
}
