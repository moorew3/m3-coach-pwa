/**
 * VOICE CONTROL — hands-free workout commands
 * ------------------------------------------------------------------
 * Uses the browser's own speech recognition (Chrome / Samsung Internet
 * / Edge). Nothing is uploaded by this module; it only turns recognised
 * phrases into app commands. Manual buttons keep working at all times.
 *
 * Flex's own voice is ignored by default so the app never answers itself.
 * A deliberate name-addressed phrase ("Flex..." / "Hey Flex...") is the
 * barge-in exception and is allowed through while he is speaking.
 */
import { isCoachSpeaking } from "@/lib/coach-voice";
import { FLEX_NAME } from "@/lib/coach-persona";
import { recordedCoachSpeechActive } from "@/v2/recorded-coach-player";
import { coachReplySpeechActive } from "@/v2/coach-reply-speech";
import { liveFlexSpeaking } from "@/v2/live-flex-bridge";
import { safetyConcern } from "@/v2/premium-safety";

export type VoiceCommand =
  | "start"
  | "pause"
  | "resume"
  | "next"
  | "previous"
  | "repeat"
  | "skip"
  | "completeSet"
  | "addTime"
  | "lessTime"
  | "swap"
  | "whatsNext"
  | "showDemo"
  | "muteCoach"
  | "unmuteCoach"
  | "coachLouder"
  | "coachQuieter"
  | "musicLouder"
  | "musicQuieter"
  | "musicPause"
  | "musicResume"
  | "cameraOn"
  | "cameraOff"
  | "gesturesOn"
  | "gesturesOff"
  | "changeWorkout"
  | "useProgram"
  | "setWeight"
  | "setReps"
  | "choiceYes"
  | "choiceNo"
  | "end";

/** Spoken small numbers, so "I got nine reps" works like "I got 9 reps". */
const WORDS: Record<string, number> = {
  zero: 0,
  one: 1,
  two: 2,
  three: 3,
  four: 4,
  five: 5,
  six: 6,
  seven: 7,
  eight: 8,
  nine: 9,
  ten: 10,
  eleven: 11,
  twelve: 12,
  thirteen: 13,
  fourteen: 14,
  fifteen: 15,
  sixteen: 16,
  seventeen: 17,
  eighteen: 18,
  nineteen: 19,
  twenty: 20,
};

const numFrom = (raw: string | undefined): number | null => {
  if (!raw) return null;
  const n = /^[\d.]+$/.test(raw) ? Number(raw) : WORDS[raw];
  return Number.isFinite(n) ? (n as number) : null;
};

const NUM = "(\\d{1,3}(?:\\.\\d)?|" + Object.keys(WORDS).join("|") + ")";
const WEIGHT_RE = new RegExp(
  `\\b${NUM}\\s*(?:pounds?|lbs?|kilograms?|kilos?|kgs?)\\b|\\b(?:set|make|change)\\s+(?:the\\s+)?weight\\s+(?:to\\s+)?${NUM}\\b`,
);
const REPS_RE = new RegExp(
  `\\b${NUM}\\s*reps?\\b|\\b(?:i\\s+(?:got|did)|that\\s+was|log|make\\s+(?:it|that))\\s+${NUM}\\b`,
);

/** The weight a spoken correction asked for, in the app's current units. */
export function weightIn(phrase: string): number | null {
  const m = WEIGHT_RE.exec(phrase.toLowerCase());
  return m ? (numFrom(m[1]) ?? numFrom(m[2])) : null;
}

/** The rep count a spoken correction asked for. */
export function repsIn(phrase: string): number | null {
  const m = REPS_RE.exec(phrase.toLowerCase());
  return m ? (numFrom(m[1]) ?? numFrom(m[2])) : null;
}

/** Ordered — the first phrase that matches wins, so longer forms come first. */
const RULES: [VoiceCommand, RegExp][] = [
  // Set corrections are checked first: "make that 135 pounds" must never be
  // mistaken for a navigation word inside the same sentence.
  ["setWeight", WEIGHT_RE],
  ["setReps", REPS_RE],
  ["choiceYes", /^\s*(yes|yeah|yep|do it|go with that|sounds good|coach yes)\s*[.!]?$/],
  ["choiceNo", /^\s*(no|nope|not this time|keep it|stay here|coach no)\s*[.!]?$/],
  [
    "cameraOn",
    /\b(camera|form coaching) on\b|\bwatch my form\b|\byes(,)? (use|turn on) (the )?camera\b/,
  ],
  ["cameraOff", /\b(camera|form coaching) off\b|\bno camera\b/],
  ["gesturesOn", /\bgestures? on\b|\bturn on gestures?\b|\byes(,)? (use|turn on) gestures?\b/],
  ["gesturesOff", /\bgestures? off\b|\bno gestures?\b/],
  [
    "changeWorkout",
    /\bchange today'?s workout\b|\bchoose (an )?activity\b|\bdifferent workout\b|\bweighted vest walk\b|\btreadmill walk\b/,
  ],
  ["useProgram", /\b(use|follow) (today'?s|the) program\b|\bprogrammed workout\b/],
  ["musicPause", /\b(pause|stop|hold) (the )?music\b/],
  ["musicResume", /\b(resume|play|start|continue) (the )?music\b/],
  ["musicLouder", /\bmusic (louder|up|higher)\b|\b(turn )?up (the )?music\b/],
  ["musicQuieter", /\bmusic (quieter|down|lower|softer)\b|\b(turn )?down (the )?music\b/],
  ["coachLouder", /\b(coach|voice) (louder|up|higher)\b|\blouder\b/],
  ["coachQuieter", /\b(coach|voice) (quieter|down|lower|softer)\b|\bquieter\b/],
  ["muteCoach", /\bmute( the)?( coach| voice)?\b|\bbe quiet\b|\bsilence\b/],
  ["unmuteCoach", /\bunmute( the)?( coach| voice)?\b|\btalk to me\b/],
  ["whatsNext", /\bwhat('| i)?s next\b|\bwhat is next\b|\bwhat now\b/],
  ["showDemo", /\bshow (me )?(the )?(form|demo|example|movement)\b|\bhow do i do (this|it)\b/],
  [
    "swap",
    /\bswap( the)? exercise\b|\bchange( the)? exercise\b|\bsubstitute\b|\breplace( the)? exercise\b/,
  ],
  ["addTime", /\b(add|plus|more) (thirty|30|fifteen|15|sixty|60)( seconds)?\b|\bmore time\b/],
  [
    "lessTime",
    /\b(reduce|minus|less|cut|take off) (thirty|30|fifteen|15|sixty|60)( seconds)?\b|\bless time\b/,
  ],
  ["next", /\bnext (exercise|step|set|move)\b|\bnext\b|\bmove on\b/],
  [
    "previous",
    /\b(previous|last|go back|back) (exercise|step|set|move)\b|\bgo back\b|\bprevious\b/,
  ],
  ["repeat", /\brepeat\b|\bsay (that )?again\b|\bagain\b/],
  ["skip", /\bskip\b/],
  [
    "completeSet",
    /^\s*(done|set done|done with (the )?set|finished( the)? set|complete( the)? set|that set is done|i(\'m| am) done)\s*[.!]?$/,
  ],
  ["end", /\bend (the )?workout\b|\bfinish (the )?workout\b|\bstop workout\b/],
  ["pause", /\bpause\b|\bhold on\b|\bwait\b/],
  ["resume", /\bresume\b|\bcontinue\b|\bkeep going\b|\bgo on\b/],
  ["start", /\bstart\b|\blet'?s go\b|\bbegin\b/],
];

/** How many seconds a time command asked for (default 30). */
export function secondsIn(phrase: string): number {
  if (/\b(fifteen|15)\b/.test(phrase)) return 15;
  if (/\b(sixty|60|a minute|one minute)\b/.test(phrase)) return 60;
  return 30;
}

export function matchCommand(phrase: string): VoiceCommand | null {
  const p = phrase.toLowerCase().trim();
  if (!p) return null;
  for (const [cmd, re] of RULES) if (re.test(p)) return cmd;
  return null;
}

/* --------------------------- recognition shell -------------------------- */

type Recognition = {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  start: () => void;
  stop: () => void;
  abort: () => void;
  onresult: ((e: SpeechRecognitionEventLike) => void) | null;
  onerror: ((e: { error?: string }) => void) | null;
  onend: (() => void) | null;
};
type SpeechRecognitionEventLike = {
  resultIndex: number;
  results: { length: number; [i: number]: { 0: { transcript: string }; isFinal: boolean } };
};

function Ctor(): (new () => Recognition) | null {
  if (typeof window === "undefined") return null;
  const w = window as unknown as {
    SpeechRecognition?: new () => Recognition;
    webkitSpeechRecognition?: new () => Recognition;
  };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null;
}

export const voiceControlAvailable = () => !!Ctor();

export interface VoiceControlState {
  listening: boolean;
  heard: string | null;
  lastCommand: VoiceCommand | null;
  error: string | null;
}

const idle: VoiceControlState = { listening: false, heard: null, lastCommand: null, error: null };
let vc: VoiceControlState = idle;
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());
const set = (patch: Partial<VoiceControlState>) => {
  vc = { ...vc, ...patch };
  emit();
};

let rec: Recognition | null = null;
let handler: ((cmd: VoiceCommand, phrase: string) => void) | null = null;
let conversationHandler: ((phrase: string) => void) | null = null;
let wanted = false;
let restartTimer: number | null = null;
let resumeWatchInstalled = false;

function scheduleRestart() {
  if (!wanted || restartTimer || typeof window === "undefined") return;
  if (document.hidden) return; // restart when the workout becomes visible again
  restartTimer = window.setTimeout(() => {
    restartTimer = null;
    if (wanted && !rec) startListening();
  }, 650);
}

function onWorkoutVisible() {
  if (!document.hidden && wanted && !rec) scheduleRestart();
}


export function setCommandHandler(fn: ((cmd: VoiceCommand, phrase: string) => void) | null) {
  handler = fn;
}

/**
 * Natural coach conversation is deliberately separate from deterministic
 * commands. Only phrases that sound directed at the trainer are forwarded,
 * so background room talk does not become an API request.
 */
export function setConversationHandler(fn: ((phrase: string) => void) | null) {
  conversationHandler = fn;
}

/** Explicit typed/tapped conversation bypasses the room-speech intent filter. */
export function submitCoachConversation(phrase: string): boolean {
  const clean = phrase.trim();
  if (!clean || !conversationHandler) return false;
  conversationHandler(clean);
  return true;
}

/** Questions take priority over ambiguous action words such as "start", "next"
 * and "pause" inside a sentence. Never pause or skip a workout because
 * someone asks "why should I pause?" or "how do I start a cable punch?".
 */
function soundsLikeAQuestion(phrase: string): boolean {
  const withoutWakeWord = phrase.trim().replace(/^(?:(?:hey|okay|ok)\s+)?(?:flex|coach)[\s,.:!?-]*/i, "");
  return /^(?:why|how|what|who|whose|when|where|which|can|could|would|should|do|does|did|is|are|am|explain|describe|tell me|help me understand)\b/i.test(withoutWakeWord);
}

function soundsDirectedAtCoach(phrase: string): boolean {
  const p = phrase.toLowerCase().trim();
  if (!p) return false;
  if (/\bcoach\b/.test(p) || p.includes(FLEX_NAME.toLowerCase())) return true;
  if (/^(why|how|what|should|can|could|do i|am i|is this|are we|when)\b/.test(p)) return true;
  if (/\b(feels?|felt|hurts?|pain|tight|heavy|light|tired|fatigued|easy|hard)\b/.test(p)) return true;
  return false;
}

/** Separate conversational questions from state-changing commands.
 * A wake name is optional for deliberate standalone commands. Strip it before
 * matching anchored commands, and do not mistake negation or room talk for an action.
 */
export function classifyRecognizedPhrase(phrase: string, coachAudioActive = false): { command: VoiceCommand | null; ask: boolean; phrase: string } | null {
  const raw = phrase.trim();
  const wake = /^(?:(?:hey|okay|ok)\s+)?flex\b[\s,.:!?-]*/i;
  const addressed = wake.test(raw);
  if (coachAudioActive && !addressed) return null;
  const clean = raw.replace(wake, "").trim();
  if (!clean) return null;
  const question = soundsLikeAQuestion(clean);
  const safety = safetyConcern(clean);
  const addressedFollowup = addressed && /^(?:and (?:last time|now|(?:my |the )?target|protein|water|carbs|fat|calories|nutrition|macros|how many did i (?:actually )?(?:do|complete)|how (?:many|much) (?:have|did) i (?:log|logged|record|recorded))|repeat that)[.!?]*$/i.test(clean);
  if (!safety && !question && /\b(?:don't|do not|never|not yet|not now)\b/i.test(clean)) return null;
  if (question || safety || addressedFollowup || /^(?:say (?:that|it) again|what did you say)[.!?]*$/i.test(clean)) return {command:null,ask:true,phrase:clean};
  let command = matchCommand(clean);
  if (command === "pause" && !/^(?:pause(?: the workout)?|hold on|wait|stop(?: for a moment)?)[.!?]*$/i.test(clean)) command=null;
  if (command === "start" && !/^(?:start(?: the workout)?|begin(?: the workout)?|let's go)[.!?]*$/i.test(clean)) command=null;
  if (command === "resume" && !/^(?:resume(?: the workout)?|continue(?: the workout)?|keep going|go on)[.!?]*$/i.test(clean)) command=null;
  if (command === "next" && !/^(?:next(?: exercise|step|set|move)?|move on)[.!?]*$/i.test(clean)) command=null;
  if (command === "skip" && !/^skip(?: (?:this|the|current) (?:exercise|set|move)| (?:exercise|set|move))?[.!?]*$/i.test(clean)) command=null;
  if (command === "repeat" && !/^repeat(?: (?:this|the|current) (?:exercise|set|move))?[.!?]*$/i.test(clean)) command=null;
  if (command === "setWeight" && /\b(?:kilograms?|kilos?|kgs?)\b/i.test(clean)) return {command:null,ask:true,phrase:clean}; // Weight controls are pounds; do not silently log kilograms as pounds.
  if (command === "setWeight" && !/^(?:set|make|change|use|log)\b|^\d|^(?:one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|thirteen|fourteen|fifteen|sixteen|seventeen|eighteen|nineteen|twenty)\b/i.test(clean)) command=null;
  if (command === "setReps" && !/^(?:i (?:got|did)|that was|log|make (?:it|that))\b|^\d|^(?:one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|thirteen|fourteen|fifteen|sixteen|seventeen|eighteen|nineteen|twenty)\b/i.test(clean)) command=null;
  if (command) return {command,ask:false,phrase:clean};
  return addressed || soundsDirectedAtCoach(clean) ? {command:null,ask:true,phrase:clean} : null;
}

export function startListening() {
  const C = Ctor();
  if (!C) {
    set({ error: "This browser can't listen for spoken commands." });
    return false;
  }
  wanted = true;
  if (!resumeWatchInstalled) {
    document.addEventListener("visibilitychange", onWorkoutVisible);
    window.addEventListener("focus", onWorkoutVisible);
    resumeWatchInstalled = true;
  }
  if (restartTimer) { window.clearTimeout(restartTimer); restartTimer = null; }
  if (rec) return true;
  const r = new C();
  rec = r;
  r.lang = "en-US";
  r.continuous = true;
  r.interimResults = false;
  r.onresult = (e) => {
    if (rec !== r || !wanted) return;
    for (let n = e.resultIndex; n < e.results.length; n++) {
      const res = e.results[n];
      if (!res.isFinal) continue;
      const phrase = res[0].transcript.trim();
      const intent = classifyRecognizedPhrase(phrase, isCoachSpeaking() || recordedCoachSpeechActive() || coachReplySpeechActive() || liveFlexSpeaking());
      if (!intent) continue;
      set({ heard: phrase, lastCommand: intent.command, error: null });
      if (intent.ask && conversationHandler) conversationHandler(intent.phrase);
      else if (intent.command && handler) handler(intent.command, intent.phrase.toLowerCase());
    }
  };
  r.onerror = (e) => {
    if (rec !== r || !wanted) return;
    const err = e?.error ?? "unknown";
    if (err === "not-allowed" || err === "service-not-allowed" || err === "audio-capture") {
      // Release a failed instance immediately so an explicit retry uses a fresh recognizer.
      wanted = false;
      rec = null;
      try { r.abort(); } catch { /* browser may already have ended */ }
      set({ listening: false, error: err === "audio-capture"
        ? "No microphone was available. Check your input device and enable listening again."
        : "Microphone access was blocked for this site. Enable microphone permission and tap listening once." });
    } else if (err !== "no-speech" && err !== "aborted") {
      set({ error: `Listening error: ${err}` });
    }
  };
  r.onend = () => {
    if (rec !== r) return; // An older recognizer must not replace a newer one.
    rec = null;
    set({ listening: false });
    // Android recognition often stops automatically after silence. Starting
    // in the same onend callback fails with InvalidStateError; schedule a new
    // instance instead and preserve the opted-in microphone session.
    if (wanted) scheduleRestart();
  };
  try {
    r.start();
    set({ listening: true, error: null });
    return true;
  } catch {
    rec = null;
    set({ listening: false, error: "Microphone could not start. Check Chrome site permissions." });
    // A new explicit Start/Enable tap is needed if browser activation failed.
    wanted = false;
    return false;
  }
}

export function stopListening() {
  wanted = false;
  if (restartTimer !== null) { if (typeof window !== "undefined") window.clearTimeout(restartTimer); restartTimer = null; }
  if (resumeWatchInstalled) {
    document.removeEventListener("visibilitychange", onWorkoutVisible);
    window.removeEventListener("focus", onWorkoutVisible);
    resumeWatchInstalled = false;
  }
  const active = rec;
  rec = null;
  try { active?.stop(); } catch { /* ignore */ }
  set({ listening: false });
}

import { useSyncExternalStore } from "react";

export function useVoiceControl(): VoiceControlState {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => vc,
    () => idle,
  );
}