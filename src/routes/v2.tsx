import { createFileRoute } from "@tanstack/react-router";
import { useCallback, useEffect, useMemo, useReducer, useRef, useState, useSyncExternalStore } from "react";
import {
  Check, Eye, Glasses, Hand, Pause, Play,
  RotateCcw, SkipForward, UserRound, Volume2, VolumeX,
} from "lucide-react";
import { CoachMotion } from "@/components/CoachMotion";
import { coachMotionFor, COACH_REFERENCE } from "@/data/coach-identity";
import type { BoxingSnapshot, BoxingStance } from "@/v2/boxing-form";
import { askLiveCoach } from "@/lib/coach-talk";
import { FLEX_NAME, FLEX_VOICE_NAME } from "@/lib/coach-persona";
import { useCoachSpeaking } from "@/lib/coach-voice";
import { metricsSnapshot, startCamera, stopCamera } from "@/lib/vision/camera";
import { v2PatternFor } from "@/lib/vision/patterns";
import {
  repsIn, setCommandHandler, setConversationHandler, startListening,
  stopListening, submitCoachConversation, useVoiceControl, voiceControlAvailable, weightIn, setStrictFlexCommands,
} from "@/lib/voice-commands";
import { V2_VIEWPOINTS, V2_WORKOUTS, viewpointFor } from "@/v2/catalog";
import { ORIGINAL_WEEK_WORKOUTS, originalWorkoutForToday } from "@/v2/original-week-workouts";
import { approvedCoachMedia, nextApprovedCoachMedia } from "@/v2/approved-coach-media";
import { LockedMediaPreview } from "@/v2/locked-media-preview";
import { recoveredMotionFor } from "@/v2/recovered-motion-media";
import { playMarcusCue, preloadMarcusAudio, stopMarcusCue } from "@/v2/marcus-cue-audio";
import {
  unlockRecordedCoachAudio,
  recordedCoachAudioBusy,
  recordedCoachSpeaking,
  subscribeRecordedCoachSpeech,
} from "@/v2/recorded-coach-player";
import { speakDetailedExercise, speakDetailedExerciseWhenReady, stopDetailedExerciseSpeech } from "@/v2/detailed-exercise-speech";
import { playFridayPremiumCue, preloadFridayPremiumCue, stopFridayPremiumCue, hasFridayPremiumCue } from "@/v2/friday-premium-voice";
import { playMarcusTrainer, stopMarcusTrainer } from "@/v2/marcus-trainer-audio";
import { stopCoachReply } from "@/v2/coach-reply-speech";
import { V2TrainingCamera } from "@/v2/training-camera";
import { M3GymRenderer } from "@/v2/renderer";
import { hasApprovedRealTimeCoach } from "@/v2/rig-release";
import { FLEX_PRESENCE_LABEL, resolveFlexPresence } from "@/v2/flex-presence";
import { LiveFlexProvider } from "@/v2/live-flex-provider";
import {
  interruptLiveFlex,
  liveFlexSpeaking,
  speakThroughLiveFlex,
  subscribeLiveFlexSpeaking,
} from "@/v2/live-flex-bridge";
import { readAthletePortrait, saveAthletePortrait } from "@/v2/athlete-portrait";
import { WorkoutOpeningScene } from "@/v2/workout-opening-scene";
import { recommendProgression, warmupPlanFor, previousCleanStreak } from "@/v2/progression";
import { saveV2History, useApp, setState, todayKey } from "@/lib/store";
import { flexSnapshot, flexContextLine, localFlexReply, normalizeFlexProfile } from "@/lib/flex-intelligence";
import { flexDailyPlan, dailyCheckFor, type DailyFocus, type DailyReadiness } from "@/lib/flex-daily-plan";
import { flexMartialPlan } from "@/lib/flex-martial-plan";
import { flexMealPlan } from "@/lib/flex-meal-plan";
import { createV2Session, v2SessionReducer, movementConfirmed, validSupersetPairs, activeSuperset } from "@/v2/session";
import type { V2Mode, V2Session } from "@/v2/types";

export const Route = createFileRoute("/v2")({
  // This browser-dependent coach must mount on the client.
  ssr: false,
  head: () => ({
    meta: [
      { title: "M3 Coach V2 — Interactive Training" },
      {
        name: "description",
        content: "Approved real-coach motion, a shared workout, and opt-in on-device movement tracking.",
      },
    ],
  }),
  component: V2Coach,
});

const V2_LOCAL_SAVE = "m3-coach-v2-local-session-v1";
// Full original week first; keep every existing V2 workout including improved boxing.
const ALL_V2_WORKOUTS = [...ORIGINAL_WEEK_WORKOUTS, ...V2_WORKOUTS];

const modeIcon: Record<V2Mode, typeof Eye> = {
  coach: UserRound,
  manual: Hand,
  shadow: Eye,
  glasses: Glasses,
};
const mmss = (seconds: number) =>
  `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;

const mountainDayKey = () =>
  new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Denver",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date());

function V2Coach() {
  // New sessions open the ORIGINAL plan for today, not the shortened V2 showcase.
  // Paused older sessions are still restored below and can be resumed safely.
  const [workoutId, setWorkoutId] = useState(() => originalWorkoutForToday().id);
  const workout = useMemo(
    () => ALL_V2_WORKOUTS.find((w) => w.id === workoutId) ?? originalWorkoutForToday(),
    [workoutId],
  );
  const [session, dispatch] = useReducer(v2SessionReducer, workout, createV2Session);
  const [hydrated, setHydrated] = useState(false);
  const appState = useApp();
  const shared = flexSnapshot(appState, todayKey(), mountainDayKey());
  const daily = flexDailyPlan(appState, mountainDayKey(), todayKey(), originalWorkoutForToday(), ALL_V2_WORKOUTS);
  const martial = flexMartialPlan(appState, ALL_V2_WORKOUTS, mountainDayKey());
  const meals = flexMealPlan(appState,todayKey());
  const [editFlexProfile, setEditFlexProfile] = useState(false);
  const [showOpening, setShowOpening] = useState(false);
  const [openingStarting, setOpeningStarting] = useState(false);
  const [athletePortrait, setAthletePortrait] = useState<string | null>(null);
  const [athleteError, setAthleteError] = useState<string | null>(null);
  const athletePicker = useRef<HTMLInputElement>(null);
  const dismissOpening = useCallback(() => {
    setShowOpening(false);
    try { window.sessionStorage.setItem("m3-v2-entrance-seen", "1"); }
    catch { /* session-only; do not block training */ }
  }, []);
  const [voiceOn, setVoiceOn] = useState(true);
  // The actual moving full-body coach is the workout's primary trainer.
  // Keep the D-ID speaking-head window optional so it cannot obscure form,
  // steps or equipment. The provider/voice remains mounted in either mode.
  const [showTalkingFace, setShowTalkingFace] = useState(false);
  const voiceControl = useVoiceControl();
  const [actualMotionPlaying, setActualMotionPlaying] = useState(false);
  const [previewMotion, setPreviewMotion] = useState(false);
  useEffect(()=>setPreviewMotion(false),[session.workout.id,session.exerciseIndex,session.running]);
  const maySwitchWorkout = !session.running && (session.phase === "complete" || (session.phase === "ready" && !session.completedSetIds.length));
  const [liveCue, setLiveCue] = useState<string | null>(null);
  // Conversation transcripts belong beside the workout, never as subtitles
  // covering the moving coach. Preserve answers when an exercise cue changes.
  const [lastCoachQuestion, setLastCoachQuestion] = useState<string | null>(null);
  const [lastCoachAnswer, setLastCoachAnswer] = useState<string | null>(null);
  const [flexQuestion, setFlexQuestion] = useState("");
  const [voiceError, setVoiceError] = useState<string | null>(null);
  const [boxingStance, setBoxingStance] = useState<BoxingStance>("orthodox");
  const [roundFeedback, setRoundFeedback] = useState<string | null>(null);
  const latestBoxing = useRef<BoxingSnapshot | null>(null);
  const lastDirectedCue = useRef("");
  const coachingClock = useRef({ key: "", start: 0, last: "" });
  const lastSpokenFeedback = useRef({ text: "", at: 0 });
  const coachTalkBusy = useRef(false);
  const [flexThinking, setFlexThinking] = useState(false);
  const coachDialogue = useRef<string[]>([]);
  const liveSpeechPlaying = useCoachSpeaking();
  const recordedSpeechPlaying = useSyncExternalStore(
    subscribeRecordedCoachSpeech,
    recordedCoachSpeaking,
    () => false,
  );
  const liveProviderSpeaking = useSyncExternalStore(
    subscribeLiveFlexSpeaking,
    liveFlexSpeaking,
    () => false,
  );
  const receiveBoxing = useCallback((snapshot: BoxingSnapshot) => { latestBoxing.current = snapshot; }, []);
  const reportRound = useCallback((report: string) => { setRoundFeedback(report); }, []);

  useEffect(() => {
    if (!hydrated) return;
    preloadMarcusAudio();
    setAthletePortrait(readAthletePortrait());
    try {
      if (session.phase === "ready" &&
          !window.sessionStorage.getItem("m3-v2-entrance-seen"))
        setShowOpening(true);
    } catch { /* still allow a skippable entrance without storage */ }
  }, [hydrated]);

  useEffect(() => {
    try {
      const saved = window.localStorage.getItem("m3-coach-v2-boxing-stance");
      if (saved === "orthodox" || saved === "southpaw") setBoxingStance(saved);
    } catch { /* device storage may be unavailable */ }
  }, []);

  useEffect(() => {
    try { window.localStorage.setItem("m3-coach-v2-boxing-stance", boxingStance); }
    catch { /* do not block training */ }
  }, [boxingStance]);

  useEffect(() => {
    // A paused local snapshot protects the current workout during a refresh.
    // This never records or persists camera frames, microphone audio or secrets.
    try {
      const raw = window.localStorage.getItem(V2_LOCAL_SAVE);
      if (raw) {
        const saved = JSON.parse(raw) as {
          version?: number;
          savedOn?: string;
          workoutId?: string;
          session?: Partial<V2Session>;
        };
        const savedWorkout = ALL_V2_WORKOUTS.find((item) => item.id === saved.workoutId);
        const s = saved.session;
        // Never let yesterday's phone snapshot override today's prescribed
        // workout. Version 1 had no date stamp, so it is intentionally not
        // restored after this fix.
        if (saved.version === 2 && saved.savedOn === mountainDayKey() && savedWorkout && s) {
          const exIdx = Math.max(0, Math.min(
            savedWorkout.exercises.length - 1,
            Number.isInteger(s.exerciseIndex) ? s.exerciseIndex! : 0,
          ));
          const setIdx = Math.max(0, Math.min(
            savedWorkout.exercises[exIdx].sets - 1,
            Number.isInteger(s.setIndex) ? s.setIndex! : 0,
          ));
          const restored: V2Session = {
            ...createV2Session(savedWorkout),
            workout: savedWorkout,
            mode: V2_VIEWPOINTS.some((v) => v.id === s.mode) ? s.mode! : "coach",
            phase: s.phase === "complete" ? "complete" : "ready",
            exerciseIndex: exIdx,
            setIndex: setIdx,
            elapsedSeconds:
              typeof s.elapsedSeconds === "number" && Number.isFinite(s.elapsedSeconds)
                ? Math.max(0, Math.floor(s.elapsedSeconds))
                : 0,
            running: false,
            phaseSecondsLeft: null,
            completedSetIds: Array.isArray(s.completedSetIds)
              ? s.completedSetIds.filter((id): id is string => typeof id === "string")
              : [],
            trainingProfile: s.trainingProfile === "general" ? "general" : "recovery",
            supersetPairs: validSupersetPairs(savedWorkout, s.supersetPairs),
            targetWeights:
              s.targetWeights && typeof s.targetWeights === "object" && !Array.isArray(s.targetWeights)
                ? s.targetWeights
                : {},
            setResults:
              s.setResults && typeof s.setResults === "object" && !Array.isArray(s.setResults)
                ? s.setResults
                : {},
          };
          setWorkoutId(savedWorkout.id);
          dispatch({ type: "restore", session: restored });
        }
      }
    } catch {
      // Storage may be unavailable; use the in-memory session in that case.
    }
    setHydrated(true);
  }, []);

  useEffect(() => {
    if (!hydrated) return;
    try {
      window.localStorage.setItem(V2_LOCAL_SAVE, JSON.stringify({
        version: 2,
        savedOn: mountainDayKey(),
        workoutId: session.workout.id,
        session: { ...session, running: false },
      }));
    } catch {
      // Private-browsing/storage restrictions must never prevent training.
    }
  }, [session, hydrated]);

  useEffect(() => {
    if (!session.running) return;
    const timer = window.setInterval(() => dispatch({ type: "tick" }), 1000);
    return () => window.clearInterval(timer);
  }, [session.running]);

  useEffect(() => {
    setLiveCue(null);
  }, [session.exerciseIndex, session.workout.id]);

  useEffect(() => {
    setStrictFlexCommands(true);
    return () => {
      setStrictFlexCommands(false);
      stopMarcusCue();
      stopMarcusTrainer();
      stopListening();
      stopDetailedExerciseSpeech();
      stopFridayPremiumCue();
      stopCoachReply();
      interruptLiveFlex();
    };
  }, []);

  useEffect(() => {
    if (!hydrated || session.phase !== "complete" || !session.completedSetIds.length) return;
    saveV2History({
      date: mountainDayKey(), workoutId: session.workout.id, title: session.workout.title,
      elapsedSeconds: session.elapsedSeconds,
      exercises: session.workout.exercises.filter((ex) => session.completedSetIds.some(
        (key) => key.startsWith(ex.id + ":")
      )).map((ex) => ({
        id: ex.id, name: ex.name, weight: session.targetWeights[ex.id] ?? 0,
        sets: Array.from({ length: ex.sets }, (_, index) =>
          session.completedSetIds.includes(ex.id + ":" + index)
            ? { ...(session.setResults[ex.id]?.[index] ?? { reps: null, cleanForm: null }), completed: true }
            : { reps: null, cleanForm: null, completed: false }),
      })),
    });
  }, [hydrated, session]);

  const exercise = session.workout.exercises[session.exerciseIndex];
  const viewpoint = viewpointFor(session.mode);
  const currentPair = activeSuperset(session);
  const dayKey = session.workout.id.startsWith("weekly-") ? session.workout.id.slice(7) : "";
  const savedSupersets = validSupersetPairs(session.workout, appState.savedPairs[dayKey] ?? []);
  const media = approvedCoachMedia(exercise);
  const preload = nextApprovedCoachMedia(session.workout.exercises, session.exerciseIndex);
  useEffect(() => {
    if (!hydrated) return;
    preloadFridayPremiumCue(exercise?.motionKey);
    preloadFridayPremiumCue(session.workout.exercises[session.exerciseIndex + 1]?.motionKey);
  }, [hydrated, session.workout.id, session.exerciseIndex, exercise?.motionKey]);
  const targetWeight = exercise ? session.targetWeights[exercise.id] ?? 0 : 0;
  const warmups = exercise ? warmupPlanFor(exercise, targetWeight, 5) : [];
  const setEntries = exercise ? session.setResults[exercise.id] ?? [] : [];
  const completedResults =
    exercise?.category === "strength"
      ? setEntries.slice(0, exercise.sets).filter(
          (entry): entry is { reps: number; cleanForm: boolean } =>
            typeof entry?.reps === "number" && typeof entry?.cleanForm === "boolean",
        )
      : [];
  const progression =
    exercise?.category === "strength" &&
    completedResults.length === exercise.sets &&
    Array.from({ length: exercise.sets }, (_, index) => session.completedSetIds.includes(exercise.id + ":" + index)).every(Boolean) &&
    targetWeight > 0
      ? recommendProgression({
          exercise,
          currentWeight: targetWeight,
          results: completedResults,
          previousTopRangeStreak: previousCleanStreak(appState.v2History ?? [], exercise, targetWeight, mountainDayKey()),
        })
      : null;

  const giveFeedback = useCallback(
    (cue: string) => {
      setLiveCue(cue);
      const now = Date.now();
      if (!voiceOn || !session.running || cue === lastSpokenFeedback.current.text ||
          now - lastSpokenFeedback.current.at < 12_000 || recordedCoachAudioBusy() ||
          (typeof window !== "undefined" && window.speechSynthesis?.speaking)) return;
      if (speakDetailedExercise(cue)) lastSpokenFeedback.current = { text: cue, at: now };
    },
    [voiceOn, session.running],
  );

  const autoCompleteCameraSet = useCallback(
    (workoutId: string, exerciseIndex: number, setIndex: number, reps: number) => {
      dispatch({ type: "camera-complete", workoutId, exerciseIndex, setIndex, reps });
    }, [],
  );

  const captureReps = useCallback(
    (reps: number) => {
      const current = session.workout.exercises[session.exerciseIndex];
      if (current?.category !== "strength") return;
      dispatch({
        type: "set-reps", exerciseId: current.id,
        setIndex: session.setIndex, reps,
      });
      setLiveCue(`Captured ${reps} camera reps. Confirm your form and complete the set.`);
    },
    [session.exerciseIndex, session.setIndex, session.workout],
  );

  useEffect(() => {
    if (session.phase === "work" && session.running) {
      setRoundFeedback(null);
      // A new strength or kick-only drill must not inherit an earlier boxer
      // observation, which could silence its own rest instructions.
      const trackedBoxing = [
        "boxingStance", "jab", "cross", "jabCross",
        "boxingCombination", "defensiveReset", "guardReset",
      ].includes(exercise?.motionKey ?? "");
      if (!trackedBoxing) latestBoxing.current = null;
    }
  }, [session.phase, session.running, session.setIndex, session.exerciseIndex, exercise?.motionKey]);

  // This runs only when the session enters a new phase or set, never per camera
  // frame. Observed form feedback remains separate and confidence-gated.
  useEffect(() => {
    if ((!session.running && session.phase !== "complete") ||
        !exercise || session.phase === "ready") return;
    const eventKey = [
      session.workout.id, session.exerciseIndex, session.setIndex, session.phase,
    ].join(":");
    if (lastDirectedCue.current === eventKey) return;
    lastDirectedCue.current = eventKey;
    // A new movement must not inherit the previous movement's spoken cue.
    stopMarcusCue();
    stopFridayPremiumCue();
    stopDetailedExerciseSpeech();


    let message = "";
    const setupCue = exercise.cues[0] ?? "Get into a stable starting position.";
    const movementCue = exercise.cues[1] ?? "Move with smooth, controlled technique.";
    const breathingCue = exercise.cues[2] ?? "Breathe steadily and keep your form controlled.";
    if (session.phase === "work") {
      const focusedCue = session.setIndex === 0
        ? `${movementCue} ${breathingCue}`
        : (session.setIndex % 2 === 1 ? movementCue : breathingCue);
      message = `${exercise.name}. Set ${session.setIndex + 1} of ${exercise.sets}. Target: ${exercise.reps ?? `${exercise.seconds ?? 30} seconds`}.${targetWeight > 0 ? ` Working weight: ${targetWeight} pounds.` : ""} ${setupCue} ${focusedCue}${exercise.seconds ? "" : " When your prescribed reps are finished, tap complete set or say complete set with hands-free commands on."}`;
    } else if (session.phase === "rest") {
      message = `Rest ${session.phaseSecondsLeft ?? exercise.restSeconds} seconds. Reset your breathing and prepare for set ${session.setIndex + 1}.`;
    } else if (session.phase === "transition") {
      const setWord = exercise.sets === 1 ? "set" : "sets";
      message = `Next: ${exercise.name}. ${exercise.sets} ${setWord}, ${exercise.reps ?? `${exercise.seconds ?? 30} seconds`}. ${setupCue}`;
    } else if (session.phase === "complete") {
      message = "Workout complete. Good work finishing your session.";
    }

    if (message) {
      setLiveCue(message);
      if (voiceOn) {
        let cancelled = false;
        const announce = async () => {
          const started = session.phase === "work"
            ? await playMarcusTrainer(exercise.motionKey)
            : session.phase === "transition"
              ? await playMarcusTrainer(exercise.motionKey, "name")
              : await speakDetailedExerciseWhenReady(message);
          if (cancelled) return;
          setVoiceError(started ? null : "Coach audio could not play. Tap Replay exercise coaching or enable the voice again.");
        };
        void announce();
        return () => {
          cancelled = true;
          stopFridayPremiumCue();
          stopDetailedExerciseSpeech();
          stopMarcusCue();
        };
      }
    }
  }, [
    session.workout.id, session.exerciseIndex, session.setIndex,
    session.phase, session.running, voiceOn, exercise?.id,
  ]);

  // Brief reminders during the set; never infer unseen reps or form.
  useEffect(() => {
    if (!session.running || !exercise || !["work", "rest"].includes(session.phase)) return;
    const key = `${session.workout.id}:${session.exerciseIndex}:${session.setIndex}:${session.phase}`;
    if (coachingClock.current.key !== key) {
      coachingClock.current = { key, start: session.elapsedSeconds, last: "" };
      return;
    }
    const elapsed = session.elapsedSeconds - coachingClock.current.start;
    let checkpoint = "";
    let message = "";
    if (session.phase === "rest" && session.phaseSecondsLeft === 5) {
      checkpoint = "ready";
      message = `Five seconds. Get ready for ${exercise.name}, set ${session.setIndex + 1}.`;
    } else if (session.phase === "rest" && elapsed >= 25 && elapsed % 30 === 25 && (session.phaseSecondsLeft ?? 0) > 20) {
      checkpoint = `recovery:${elapsed}`;
      message = "Recovery. Settle your breathing and prepare your next set with control.";
    } else if (session.phase === "work" && session.phaseSecondsLeft === 10 && (exercise.seconds ?? 0) >= 25) {
      checkpoint = "finish";
      message = "Ten seconds left. Keep your technique controlled.";
    } else if (session.phase === "work" && elapsed >= 25 && elapsed % 30 === 25 && (session.phaseSecondsLeft === null || session.phaseSecondsLeft > 15)) {
      checkpoint = `form:${elapsed}`;
      const cue = exercise.cues[1 + (Math.floor(elapsed / 30) % Math.max(1, exercise.cues.length - 1))] ?? "Move smoothly and breathe steadily.";
      message = `${exercise.name}. ${cue}`;
    }
    if (!message || coachingClock.current.last === checkpoint) return;
    coachingClock.current.last = checkpoint;
    // Let the initial instruction finish; reminders must never double-talk.
    if (recordedCoachAudioBusy() || (typeof window !== "undefined" && window.speechSynthesis?.speaking)) return;
    setLiveCue(message);
    if (voiceOn) {
      if (checkpoint.startsWith("form:")) {
        void playMarcusTrainer(exercise.motionKey, Math.floor(elapsed / 30) % 2 === 0 ? "movement" : "breathing");
      } else speakDetailedExercise(message);
    }
  }, [session.elapsedSeconds, session.running, session.phaseSecondsLeft, session.phase, session.setIndex, session.exerciseIndex, session.workout.id, exercise, voiceOn]);

  // The existing speech recognizer manages Android microphone restarts and
  // ignores the coach's own spoken responses. Workout state remains authoritative.
  useEffect(() => {
    setCommandHandler((command, phrase) => {
      switch (command) {
        case "start":
        case "resume":
          if (daily.status === "stop") { setLiveCue(daily.detail); return; }
          dispatch({ type: "start" });
          setLiveCue(movementConfirmed(session) ? "Workout resumed." : "Review your workout or movement before starting.");
          return;
        case "pause":
          setPreviewMotion(false);
          stopMarcusTrainer();
          interruptLiveFlex();
          stopCoachReply();
          stopMarcusCue();
          stopFridayPremiumCue();
          stopDetailedExerciseSpeech();
          dispatch({ type: "pause" });
          setLiveCue("Workout paused.");
          return;
        case "completeSet": {
          if (!session.running || session.phase !== "work" || !movementConfirmed(session)) {
            setLiveCue("No active set to complete. Review or resume your workout first.");
            return;
          }
          const observed = metricsSnapshot();
          if (exercise?.category === "strength" &&
              session.setResults[exercise.id]?.[session.setIndex]?.reps == null &&
              observed && observed.confidence >= 0.65 && observed.reps > 0) {
            dispatch({
              type: "set-reps", exerciseId: exercise.id,
              setIndex: session.setIndex, reps: observed.reps,
            });
          }
          dispatch({ type: "complete-set" });
          setLiveCue("Set complete. Keep moving with the coach.");
          return;
        }
        case "next":
        case "skip":
          dispatch({ type: "skip-exercise" });
          setLiveCue("Movement skipped. Review the next movement before training.");
          return;
        case "previous":
          dispatch({
            type: "select-exercise",
            exerciseIndex: Math.max(0, session.exerciseIndex - 1),
          });
          return;
        case "repeat":
          if (exercise && voiceOn) { stopMarcusCue(); stopMarcusTrainer(); stopFridayPremiumCue(); stopDetailedExerciseSpeech(); interruptLiveFlex(); void playMarcusTrainer(exercise.motionKey, "full").then(ok=>{if(!ok)setLiveCue("Original Marcus instruction is unavailable. Use the written exercise cues.");}); }
          else setLiveCue(exercise?.cues.join(". ") ?? "Select an exercise first.");
          return;
        case "showDemo":
          dispatch({ type: "set-mode", mode: "coach" });
          if (!session.running) setPreviewMotion(true);
          setLiveCue(approvedCoachMedia(exercise) ? "Opening the existing exercise demonstration." : "No approved demonstration for this movement yet.");
          return;
        case "cameraOn":
          void startCamera(v2PatternFor(exercise?.motionKey));
          return;
        case "cameraOff":
          stopCamera();
          return;
        case "setReps": {
          const reps = repsIn(phrase);
          if (reps !== null && exercise?.category === "strength") {
            dispatch({
              type: "set-reps", exerciseId: exercise.id,
              setIndex: session.setIndex, reps,
            });
            setLiveCue(`Logged ${reps} reps. Confirm your form before completing this set.`);
          }
          return;
        }
        case "setWeight": {
          const weight = weightIn(phrase);
          if (weight !== null && exercise?.category === "strength") {
            dispatch({
              type: "set-target-weight", exerciseId: exercise.id, weight,
            });
            setLiveCue(`Set target weight to ${weight} pounds.`);
          }
          return;
        }
        case "whatsNext": {
          const next = session.workout.exercises[session.exerciseIndex + 1];
          const line = next ? `Next is ${next.name}.` : "That is the final movement.";
          setLiveCue(line);
          if (voiceOn) {
            if (session.workout.id === "weekly-fri" && next) {
              stopDetailedExerciseSpeech();
              void playFridayPremiumCue(next.motionKey).then((started) => {
                if (!started) speakDetailedExercise(
                  `${line} ${next.cues[0] ?? "Get into position."}`,
                );
              });
            } else {
              stopMarcusCue();
              stopFridayPremiumCue();
              if (next) void playMarcusTrainer(next.motionKey, "setup");
            }
          }
          return;
        }
        case "muteCoach":
          stopMarcusTrainer();
          interruptLiveFlex();
          stopCoachReply();
          setVoiceOn(false);
          stopMarcusCue();
          stopDetailedExerciseSpeech();
          stopFridayPremiumCue();
          return;
        case "unmuteCoach":
          lastDirectedCue.current = "";
          setVoiceOn(true);
          unlockRecordedCoachAudio();
          setLiveCue(`${FLEX_NAME}'s ${FLEX_VOICE_NAME} voice is on. Detailed coaching remains on screen.`);
          return;
        case "end":
          setPreviewMotion(false);
          stopMarcusTrainer();
          interruptLiveFlex();
          stopCoachReply();
          stopMarcusCue();
          stopFridayPremiumCue();
          stopDetailedExerciseSpeech();
          dispatch({ type: "pause" });
          stopListening();
          setLiveCue("Workout paused. Your session stays here.");
          return;
        default:
          setLiveCue("Command heard. Use the workout controls for that action.");
      }
    });
    setConversationHandler((phrase) => {
      if (coachTalkBusy.current) { setLiveCue("Flex is still answering the previous question."); return; }

      // A deliberate conversation turn takes priority over canned coaching.
      // Stop current Flex audio so he listens instead of talking over the athlete.
      stopMarcusCue();
      stopMarcusTrainer();
      stopFridayPremiumCue();
      stopDetailedExerciseSpeech();
      stopCoachReply();
      interruptLiveFlex();

      const metrics = metricsSnapshot();
      const boxer = exercise?.category === "boxing" ? latestBoxing.current : null;
      const boxerReliable = Boolean(boxer && boxer.confidence >= 0.65);
      const currentResult = exercise ? session.setResults[exercise.id]?.[session.setIndex] : undefined;
      const dialogueBefore = coachDialogue.current.slice(-8);
      const next = session.workout.exercises[session.exerciseIndex + 1];
      const context = {
        nutrition: ("Martial arts practice focus: "+martial.current.title+". Meal plan: "+meals.prefs.meals+" meals, "+meals.prefs.pattern+" pattern. "+daily.headline+". "+daily.detail+" "+flexContextLine(shared)).slice(0,1800),
        workout: session.workout.title,
        exercise: exercise?.name,
        phase: session.phase,
        setNumber: session.setIndex + 1,
        totalSets: exercise?.sets,
        target: exercise?.reps,
        weight: targetWeight ? String(targetWeight) : undefined,
        reps: currentResult?.reps ? String(currentResult.reps) : undefined,
        next: next?.name,
        dialogue: dialogueBefore,
        camera: {
          active: Boolean((metrics && metrics.confidence >= 0.55) || boxerReliable),
          confidence: boxerReliable ? boxer!.confidence : metrics?.confidence,
          reps: boxerReliable ? boxer!.leadPunches + boxer!.rearPunches : metrics?.reps,
          romAvg: metrics?.romAvg,
          symmetry: metrics?.symmetry,
          cue: boxerReliable ? boxer!.lastCorrection : metrics?.cue,
        },
      };
      coachTalkBusy.current = true;
      setLastCoachQuestion(phrase);
      setLastCoachAnswer(null);
      setFlexThinking(true);
      setLiveCue(`${FLEX_NAME} is thinking…`);
      void askLiveCoach(phrase, context)
        .then(async (reply) => {
          const observed = boxerReliable && boxer
            ? boxer.lastCorrection ||
              ("The camera recorded " + boxer.leadPunches + " completed lead-hand cycles and " +
              boxer.rearPunches + " rear-hand cycles. I cannot verify impact or hidden foot pivot.")
            : null;
          const line = /chest pain|faint|dizz|numb|sharp pain|severe pain/i.test(phrase) ? localFlexReply(phrase, shared, session.workout.title, exercise?.name) : daily.status === "stop" ? daily.detail : reply || (/form|camera|how did.*look/i.test(phrase) ? observed : null) || (/what.*today|today.*plan|train.*today|daily plan/i.test(phrase) ? daily.headline + ". " + daily.detail + " " + daily.nutrition : localFlexReply(phrase, shared, session.workout.title, exercise?.name));
          coachDialogue.current = [
            ...coachDialogue.current,
            `Athlete: ${phrase}`,
            `${FLEX_NAME}: ${line}`,
          ].slice(-8);
          setLiveCue(line);
          setLastCoachAnswer(line);
          // The brain has finished its answer; provider callbacks now own the
          // speaking state so the UI can transition Thinking → Speaking.
          setFlexThinking(false);
          if (voiceOn) {
            const spokenByLiveFlex = await speakThroughLiveFlex(line);
            setVoiceError(spokenByLiveFlex ? null :
              "Reply shown as text: approved synchronized Marcus speech is not connected.");
          }
        })
        .finally(() => {
          coachTalkBusy.current = false;
          setFlexThinking(false);
        });
    });
    return () => {
      setCommandHandler(null);
      setConversationHandler(null);
    };
  }, [
    session.exerciseIndex, session.workout, session.phase, session.running,
    session.clearedExerciseIds, session.setResults, session.supersetPairs, session.trainingProfile, session.planConfirmed, appState,
    session.setIndex, exercise?.id, exercise?.motionKey,
    exercise?.name, exercise?.sets, exercise?.reps, targetWeight, voiceOn,
  ]);

  const toggleVoice = async () => {
    if (voiceOn) {
      stopMarcusTrainer();
      interruptLiveFlex();
      stopCoachReply();
      stopMarcusCue();
      stopDetailedExerciseSpeech();
      stopFridayPremiumCue();
      setVoiceOn(false);
      setVoiceError(null);
      return;
    }

    setVoiceError(null);
    const started = unlockRecordedCoachAudio();
    if (started) {
      lastDirectedCue.current = "";
      setVoiceOn(true);
      setLiveCue("Coach audio enabled. Loading the current exercise instruction.");
      return;
    }

    const fallbackStarted = speakDetailedExercise("Coach voice is on.");
    setVoiceOn(fallbackStarted);
    setVoiceError(
      fallbackStarted
        ? null
        : "Coach audio could not start. Press the voice button once to unlock audio on this device.",
    );
  };

  const toggleWorkout = () => {
    if (session.running) {
      stopMarcusTrainer();
      interruptLiveFlex();
      stopMarcusCue();
      stopFridayPremiumCue();
      stopDetailedExerciseSpeech();
      dispatch({ type: "pause" });
      return;
    }

    if (daily.status === "stop") { setLiveCue(daily.detail); return; }
    // A Start/Resume tap is a browser-approved user gesture. Use it to keep
    // coach audio unlocked across Coach, Shadow, Manual and Glasses scenes.
    unlockRecordedCoachAudio();
    if (voiceControlAvailable() && !voiceControl.listening) startListening();
    lastDirectedCue.current = "";
    dispatch({ type: "start" });
  };

  const startFromOpening = async () => {
    if (openingStarting) return;
    if (daily.status === "stop") { dismissOpening(); setLiveCue(daily.detail); return; }
    if (!movementConfirmed(session)) {
      dismissOpening();
      setLiveCue("Review your workout or movement before starting.");
      return;
    }
    setOpeningStarting(true);
    setVoiceError(null);
    // Start Workout is the only opening-scene exit and also unlocks audio.
    const started = await playMarcusCue("intro", true);
    if (started) setVoiceOn(true);
    else if (!speakDetailedExercise(`${FLEX_NAME} is ready. Starting your workout.`)) {
      setVoiceOn(false);
      setVoiceError("Coach audio could not start. Tap the voice button once after the workout opens.");
    }
    if (voiceControlAvailable() && !voiceControl.listening) startListening();
    lastDirectedCue.current = "";
    dismissOpening();
    setOpeningStarting(false);
    dispatch({ type: "start" });
  };

  const stageTitle = session.phase === "complete" ? "Workout complete"
    : session.phase === "rest" ? "Rest / get ready" : exercise?.name ?? "";
  const showCoach = session.mode === "coach" || session.mode === "shadow";
  const glasses = session.mode === "glasses";
  const isFighterMovement = exercise?.category === "boxing" || exercise?.category === "kickboxing";
  const guardClip = isFighterMovement ? coachMotionFor("guardReset") : undefined;
  const stageMedia = session.phase === "rest" && guardClip ? guardClip : media;
  const stableCoachFraming = exercise?.motionKey === "hamstringCurl";
  const stagePreloadUrl = isFighterMovement
    ? session.phase === "rest" ? media?.url : guardClip?.url
    : preload?.url;
  const videoPlaying = (!session.running && previewMotion && session.phase !== "complete") || (session.running && (session.phase === "work" ||
    (session.phase === "rest" && isFighterMovement && Boolean(guardClip))));
  // Full 6s technique demonstrations play seven complete guard-to-guard
  // cycles within the 40s bell. The full-length combo is nearly 1:1.
  const videoRate = session.phase === "work" && isFighterMovement && exercise?.seconds === 40
    ? exercise.motionKey === "boxingCombination" ? 1.017 : 1.05
    : 1;
  const realTimeRigReady = (showCoach || glasses) && hasApprovedRealTimeCoach(exercise?.motionKey);
  const flexPresence = resolveFlexPresence({
    thinking: flexThinking,
    speaking: liveSpeechPlaying || recordedSpeechPlaying || liveProviderSpeaking,
    demonstrating: Boolean(showCoach && stageMedia && videoPlaying && actualMotionPlaying && !realTimeRigReady),
    listening: voiceControl.listening,
  });

  return (
    <main className="min-h-dvh bg-[#080b0f] text-white">
      <div className="mx-auto max-w-7xl px-3 py-3 sm:px-5">
        <input
          ref={athletePicker}
          type="file"
          accept="image/png,image/jpeg,image/webp"
          className="sr-only"
          aria-label="Select your approved athlete avatar image"
          onChange={(event) => {
            const chosen = event.currentTarget.files?.[0];
            event.currentTarget.value = "";
            if (!chosen) return;
            setAthleteError(null);
            void saveAthletePortrait(chosen)
              .then((source) => setAthletePortrait(source))
              .catch((error: unknown) => setAthleteError(
                error instanceof Error ? error.message : "Could not save your avatar.",
              ));
          }}
        />
        <header className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-white/10 bg-[#111820] px-4 py-3">
          <div>
            <p className="text-[10px] font-black uppercase tracking-[.32em] text-cyan-300">
              M3 Coach V2
            </p>
            <h1 className="mt-1 text-lg font-black">Interactive training</h1>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <a
              href="/rig-qa"
              title="Separate full-body Flex test; does not change your actual workouts"
              className="flex min-h-11 items-center rounded-xl border border-cyan-300/35 bg-cyan-300/10 px-3 text-xs font-black text-cyan-100"
            >
              3D lab · test only
            </a>
            <button
              type="button"
              onClick={() => {
                if (session.running) dispatch({ type: "pause" });
                setShowOpening(true);
                if (voiceOn) void playMarcusCue("intro");
              }}
              className="min-h-11 rounded-xl border border-white/20 bg-white/5 px-3 text-xs font-black text-white/85"
            >
              Opening scene
            </button>
          <button
            type="button"
            onClick={() => {
              if (!maySwitchWorkout) return;
              const boxing = V2_WORKOUTS.find((item) => item.id === "boxing-kickboxing");
              if (!boxing) return;
              setWorkoutId(boxing.id);
              dispatch({ type: "reset", workout: boxing });
              dispatch({ type: "set-mode", mode: "shadow" });
            }}
            disabled={!maySwitchWorkout}
            className="min-h-11 max-w-[48%] rounded-xl border border-cyan-300/30 bg-cyan-300/10 px-3 text-[11px] font-black uppercase leading-tight tracking-wide text-cyan-200 disabled:opacity-40"
          >
            Boxing + Kickboxing
          </button>
          </div>
        </header>
        <div
          role="status"
          aria-live="polite"
          data-flex-presence={flexPresence}
          className="mt-2 flex min-h-10 items-center justify-between gap-3 rounded-xl border border-white/10 bg-black/35 px-3 text-xs"
        >
          <span className="font-black text-cyan-200">{FLEX_PRESENCE_LABEL[flexPresence]}</span>
          <span className="text-white/50">Voice · {FLEX_VOICE_NAME}</span>
        </div>
        <div className="mt-3 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-cyan-300/25 bg-cyan-300/[.07] px-4 py-3">
          <div>
            <p className="text-xs font-black text-cyan-200">Your original seven-day training plan is available here.</p>
            <p className="mt-1 text-xs text-white/65">Today's program: {originalWorkoutForToday().title}. Missing videos do not remove exercises.</p>
          </div>
          <button
            type="button"
            onClick={() => {
              if (!maySwitchWorkout) return;
              const day = originalWorkoutForToday();
              setWorkoutId(day.id);
              dispatch({ type: "reset", workout: day });
              setLiveCue("Original " + day.title + " workout loaded. Press Start when ready.");
            }}
            disabled={!maySwitchWorkout}
            className="min-h-11 rounded-xl bg-cyan-300 px-4 text-xs font-black text-black disabled:opacity-40"
          >
            Load today's FULL workout
          </button>
        </div>
        {athleteError && (
          <p role="alert" className="mt-2 rounded-xl border border-amber-300/30 bg-amber-300/10 px-3 py-2 text-xs text-amber-100">
            {athleteError}
          </p>
        )}

        {session.phase !== "complete" && (
          <div className="mt-3 flex flex-wrap items-center gap-2" aria-label="Training profile">
            <span className="text-xs text-white/65">Training:</span>
            <button type="button" disabled={session.running} aria-pressed={session.trainingProfile === "general"} onClick={() => dispatch({ type: "set-training-profile", profile: "general" })} className={`min-h-10 rounded-lg border px-3 text-xs font-bold disabled:opacity-40 ${session.trainingProfile === "general" ? "border-cyan-300 bg-cyan-300/15 text-cyan-100" : "border-white/20"}`}>Full-body training</button>
            <button type="button" disabled={session.running} aria-pressed={session.trainingProfile === "recovery"} onClick={() => dispatch({ type: "set-training-profile", profile: "recovery" })} className={`min-h-10 rounded-lg border px-3 text-xs font-bold disabled:opacity-40 ${session.trainingProfile === "recovery" ? "border-cyan-300 bg-cyan-300/15 text-cyan-100" : "border-white/20"}`}>Movement review</button>
          </div>
        )}
        {!movementConfirmed(session) && session.phase !== "complete" && (
          <section className="mt-3 rounded-xl border border-amber-300/30 bg-amber-300/5 p-3" aria-label="Movement readiness">
            <p className="text-sm font-bold">{session.trainingProfile === "general" ? "Review the full workout before training" : "Review before training: " + exercise?.name}</p>
            <p className="mt-1 text-xs text-white/70">{session.trainingProfile === "general" ? "Standing, seated and bench exercises are supported. Review the planned movements and choose Movement review if any need individual checks. Skip any unsuitable exercise." : "Only continue if this exact movement, equipment and load are allowed under your current exercise restrictions. If unsure, skip it and check with your clinician. The coach cannot determine medical clearance."}</p>
            <div className="mt-3 flex flex-wrap gap-2">
              <button type="button" disabled={session.running} onClick={() => session.trainingProfile === "general" ? dispatch({ type: "confirm-plan", workoutId: session.workout.id }) : dispatch({ type: "confirm-movement", workoutId: session.workout.id, exerciseIndex: session.exerciseIndex })} className="min-h-11 rounded-lg bg-cyan-300 px-3 text-xs font-bold text-black disabled:opacity-40">{session.trainingProfile === "general" ? "Workout reviewed" : "Confirm movement is permitted"}</button>
              <button type="button" onClick={() => dispatch({ type: "skip-exercise" })} className="min-h-11 rounded-lg border border-white/20 px-3 text-xs font-bold">{currentPair ? "Skip remaining pair" : "Skip movement"}</button>
            </div>
          </section>
        )}
        <div className="mt-3 grid gap-3 lg:grid-cols-[minmax(0,1fr)_320px]">
          <section className="relative h-[78dvh] min-h-[520px] max-h-[760px] self-start overflow-hidden rounded-3xl border border-white/10 bg-[#070c12]">
            <LiveFlexProvider
              presence={flexPresence}
              visible={showCoach && session.phase !== "complete" && (showTalkingFace || !stageMedia)}
            />
            {realTimeRigReady && <M3GymRenderer session={session} />}
            {!session.running && showCoach && !realTimeRigReady && stageMedia && session.phase !== "complete" && (
              <button type="button" onClick={()=>setPreviewMotion(v=>!v)} className="absolute right-4 top-24 z-20 min-h-11 rounded-xl border border-white/25 bg-black/75 px-3 text-xs font-bold">{previewMotion?"Stop demo":"Watch demo"}</button>
            )}
            {showCoach && !realTimeRigReady && stageMedia && (
              <CoachMotion
                key={stageMedia.url}
                url={stageMedia.url}
                playing={showCoach && videoPlaying}
                onPlaybackChange={setActualMotionPlaying}
                rate={videoRate}
                stableFraming={stableCoachFraming}
                cycleKey={`${session.workout.id}:${session.exerciseIndex}:${session.setIndex}:${session.phase === "rest" ? "rest" : "work"}`}
                preloadUrl={stagePreloadUrl}
                className="absolute inset-x-0 top-[90px] bottom-[124px] w-full lg:top-[72px] lg:bottom-[118px]"
                label={`Approved coach demonstrating ${exercise?.name ?? "movement"}`}
              />
            )}
            {showCoach && !realTimeRigReady && !stageMedia && (
              <div
                className="absolute inset-0 bg-[#070c12]"
                data-testid="motion-pending-stage"
                aria-label={`Approved motion pending for ${exercise?.name ?? "movement"}`}
              >
                <div className="absolute inset-x-4 top-1/3 rounded-xl border border-white/15 bg-black/60 p-4 text-center">
                  <p className="font-bold">Approved demonstration pending</p>
                  <p className="mt-2 text-sm text-white/65">Follow the written setup only if you already know the exercise and have clearance. No substitute trainer will be shown.</p>
                </div>
              </div>
            )}
            {glasses && !realTimeRigReady && (
              <div className="absolute inset-0 grid place-items-center bg-[radial-gradient(circle_at_center,#142630,#05090d_65%)]">
                <div className="w-[85%] max-w-lg rounded-2xl border border-cyan-300/35 bg-cyan-300/5 p-6">
                  <p className="text-xs font-black uppercase tracking-[.25em] text-cyan-300">
                    Glasses / first-person HUD
                  </p>
                  <p className="mt-4 text-3xl font-black">{stageTitle}</p>
                  <p className="mt-2 text-lg text-cyan-200">
                    {session.phaseSecondsLeft !== null
                      ? `${session.phaseSecondsLeft}s remaining`
                      : exercise?.reps ?? "Follow your session"}
                  </p>
                  <p className="mt-4 text-xs leading-relaxed text-white/50">
                    This is a compact phone HUD. Wearable display integration is not yet verified.
                  </p>
                </div>
              </div>
            )}

            {glasses && realTimeRigReady && (
              <div className="pointer-events-none absolute bottom-[104px] left-3 z-[4] rounded-xl border border-cyan-300/35 bg-black/70 px-3 py-2 text-xs font-black text-cyan-200">
                FIRST-PERSON · {session.phaseSecondsLeft !== null
                  ? `${session.phaseSecondsLeft}s remaining`
                  : exercise?.reps}
              </div>
            )}
            <div className="pointer-events-none absolute inset-0 z-[3] bg-gradient-to-b from-black/70 via-transparent to-black/75" />

            <div className="pointer-events-none absolute inset-x-0 top-0 z-[4] p-3">
              <div className="max-w-[min(80%,450px)] rounded-xl bg-black/60 p-3 backdrop-blur-sm">
                <p className="text-[10px] font-black uppercase tracking-[.22em] text-cyan-300">
                  {viewpoint.label} · {session.phase}
                </p>
                <h2 className="mt-1 text-xl font-black uppercase leading-tight sm:text-2xl">
                  {stageTitle}
                </h2>
                <p className="mt-1 text-xs font-semibold text-white/70">
                  {exercise?.seconds ? `${exercise.seconds}s work` : exercise?.reps ?? ""} · Set
                  {" "}{Math.min(session.setIndex + 1, exercise?.sets ?? 1)}/{exercise?.sets ?? 1}
                </p>
              </div>
            </div>

            <V2TrainingCamera
              session={session}
              onCue={giveFeedback}
              onRepCapture={captureReps}
              onAutoComplete={autoCompleteCameraSet}
              stance={boxingStance}
              onBoxingSnapshot={receiveBoxing}
              onRoundSummary={reportRound}
            />

            <div className="absolute inset-x-0 bottom-0 z-[9] p-3">
              <div className="rounded-2xl border border-white/10 bg-black/80 p-3 backdrop-blur-xl">
                <div className="flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <p className="truncate text-xs font-black">{session.workout.title}</p>
                    <p className="mt-1 text-[11px] text-white/50">
                      {mmss(session.elapsedSeconds)} elapsed
                      {session.phaseSecondsLeft !== null
                        ? ` · ${session.phaseSecondsLeft}s left`
                        : ""}
                    </p>
                  </div>
                  <div className="flex shrink-0 gap-2">
                    <button
                      type="button"
                      onClick={toggleWorkout}
                      disabled={session.phase === "complete" || (!session.running && (!movementConfirmed(session) || daily.status === "stop"))}
                      className="flex min-h-11 items-center justify-center gap-2 rounded-xl bg-cyan-300 px-4 text-xs font-black uppercase text-black disabled:opacity-35"
                      aria-label={session.running ? "Pause workout" : "Start workout"}
                    >
                      {session.running ? <Pause className="size-5" /> : <Play className="size-5" />}
                      <span>{session.running ? "Pause" : "Start"}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => dispatch({ type: "complete-set" })}
                      disabled={session.phase !== "work" || !session.running}
                      className="grid size-11 place-items-center rounded-xl bg-white/15 disabled:opacity-35"
                      aria-label="Complete set and advance"
                    >
                      <SkipForward className="size-5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        if (!maySwitchWorkout && !window.confirm("Reset this session and discard its unfinished sets?")) return;
                        stopMarcusCue(); stopMarcusTrainer(); stopDetailedExerciseSpeech(); stopFridayPremiumCue(); interruptLiveFlex();
                        dispatch({ type: "reset", workout });
                      }}
                      className="grid size-11 place-items-center rounded-xl bg-white/15"
                      aria-label="Reset workout"
                    >
                      <RotateCcw className="size-5" />
                    </button>
                  </div>
                </div>
              </div>
            </div>
          </section>

          <aside className="space-y-3">
            <section className="rounded-3xl border border-white/10 bg-white/[.035] p-3">
              <div className="mb-3 flex items-center justify-between gap-2 rounded-2xl border border-white/10 bg-black/35 p-2">
                <div className="flex items-center gap-2">
                  <img src={COACH_REFERENCE} alt="Approved M3 coach" className="size-11 rounded-xl border border-cyan-300/25 object-cover object-top" />
                  {athletePortrait && (
                    <img src={athletePortrait} alt="Your approved athlete avatar" className="size-11 rounded-xl border border-white/20 object-cover object-top" />
                  )}
                  <p className="max-w-28 text-[10px] font-black leading-tight text-white/75">
                    {athletePortrait ? "Your coach + your athlete" : "Original M3 coach"}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => athletePicker.current?.click()}
                  className="min-h-10 rounded-lg bg-white/10 px-3 text-[10px] font-black text-cyan-200"
                >
                  {athletePortrait ? "Change my avatar" : "Add my avatar"}
                </button>
              </div>
              <p className="px-1 text-[10px] font-black uppercase tracking-[.24em] text-white/50">
                One workout · four viewpoints
              </p>
              <div className="mt-3 grid grid-cols-2 gap-2">
                {V2_VIEWPOINTS.map((mode) => {
                  const Icon = modeIcon[mode.id];
                  const active = session.mode === mode.id;
                  return (
                    <button
                      key={mode.id}
                      type="button"
                      onClick={() => dispatch({ type: "set-mode", mode: mode.id })}
                      className={`min-h-[76px] rounded-2xl border p-3 text-left ${
                        active
                          ? "border-cyan-300 bg-cyan-300/15"
                          : "border-white/10 bg-black/25"
                      }`}
                    >
                      <Icon className={`size-5 ${active ? "text-cyan-300" : "text-white/55"}`} />
                      <p className="mt-2 text-sm font-black">{mode.label}</p>
                    </button>
                  );
                })}
              </div>
            </section>

            {roundFeedback && (exercise?.category === "boxing" || exercise?.category === "kickboxing") && (
              <section className="rounded-3xl border border-cyan-300/30 bg-cyan-300/[.06] p-4">
                <p className="text-[10px] font-black uppercase tracking-[.24em] text-cyan-300">Observed round review</p>
                <p className="mt-2 text-sm leading-relaxed text-white/85">{roundFeedback}</p>
                <button
                  type="button"
                  disabled
                  className="mt-3 min-h-10 rounded-xl bg-white/10 px-3 text-xs font-black text-white disabled:opacity-45"
                >
                  Marcus review audio needs full runtime
                </button>
              </section>
            )}

            {(exercise?.category === "boxing" || exercise?.category === "kickboxing") && (
              <section className="rounded-3xl border border-white/10 bg-white/[.035] p-4">
                <p className="text-[10px] font-black uppercase tracking-[.24em] text-white/50">Your boxing stance</p>
                <div className="mt-2 grid grid-cols-2 gap-2">
                  {(["orthodox", "southpaw"] as const).map((choice) => (
                    <button
                      key={choice}
                      type="button"
                      onClick={() => setBoxingStance(choice)}
                      className={`min-h-11 rounded-xl border px-2 text-xs font-black ${boxingStance === choice
                        ? "border-cyan-300 bg-cyan-300/15 text-cyan-100"
                        : "border-white/10 bg-black/30 text-white/65"}`}
                    >
                      {choice === "orthodox" ? "Orthodox · left lead" : "Southpaw · right lead"}
                    </button>
                  ))}
                </div>
                <p className="mt-2 text-[11px] leading-relaxed text-white/50">
                  Put your phone far enough back to show your head, hands and feet, at about chest height and a three-quarter angle. Camera cues assess visible movement, not punch power or hidden foot pivot.
                </p>
              </section>
            )}

            {showCoach && (
              <section className="rounded-3xl border border-cyan-300/20 bg-cyan-300/[.04] p-3">
                <p className="text-[10px] font-black uppercase tracking-[.18em] text-cyan-200">Full-body trainer display</p>
                <p className="mt-1 text-xs leading-relaxed text-white/65">Exercise demonstrations fill the stage. Marcus continues coaching either way.</p>
                <button
                  type="button"
                  aria-pressed={showTalkingFace}
                  onClick={() => setShowTalkingFace((shown) => !shown)}
                  className={`mt-3 min-h-11 w-full rounded-xl border px-3 text-xs font-black ${showTalkingFace ? "border-cyan-300 bg-cyan-300/15 text-cyan-100" : "border-white/15 bg-black/40 text-white/80"}`}
                >
                  {showTalkingFace ? "Hide talking-face inset" : "Show optional talking-face inset"}
                </button>
              </section>
            )}
            <section className="rounded-3xl border border-white/10 bg-white/[.035] p-4">
              <button
                type="button"
                onClick={() => void toggleVoice()}
                className={`flex min-h-12 w-full items-center justify-center gap-2 rounded-xl text-xs font-black uppercase ${
                  voiceOn
                    ? "bg-cyan-300/15 text-cyan-200"
                    : "bg-white/10 text-white/80"
                }`}
              >
                {voiceOn ? <Volume2 className="size-5" /> : <VolumeX className="size-5" />}
                {voiceOn ? `${FLEX_NAME} voice on · ${FLEX_VOICE_NAME}` : `Enable ${FLEX_NAME} voice`}
              </button>
              {hasFridayPremiumCue(exercise?.motionKey) && (
                <button
                  type="button"
                  disabled={!voiceOn || !["ready", "work"].includes(session.phase)}
                  onClick={() => {
                    stopMarcusCue();
                    stopFridayPremiumCue();
                    stopDetailedExerciseSpeech();
                    void playFridayPremiumCue(exercise?.motionKey).then((started) => {
                      setVoiceError(started ? null : "Exercise coaching could not play. Tap Replay exercise coaching to retry.");
                    });
                  }}
                  className="mt-2 min-h-11 w-full rounded-xl border border-cyan-300/25 px-3 text-xs font-bold text-cyan-100 disabled:opacity-40"
                >
                  Replay exercise coaching
                </button>
              )}
              <p className="mt-2 text-[11px] text-white/45">
                Marcus's approved recordings teach the workout. Unrecorded replies remain text until approved synchronized Marcus speech is connected.
              </p>
              {(flexThinking || lastCoachAnswer) && (
                <div data-testid="flex-conversation-reply" aria-live="polite"
                  className="mt-3 rounded-2xl border border-cyan-300/30 bg-black/55 px-3 py-3">
                  <p className="text-[10px] font-black uppercase tracking-[.17em] text-cyan-200">
                    {flexThinking ? "Flex · Thinking" : "Flex · Answer"}
                  </p>
                  {lastCoachQuestion && <p className="mt-2 text-[11px] text-white/50">You: {lastCoachQuestion}</p>}
                  <p className="mt-2 text-sm leading-relaxed text-white/90">
                    {flexThinking ? "Preparing your answer…" : lastCoachAnswer}
                  </p>
                  {!flexThinking && lastCoachAnswer && voiceOn && (
                    <button type="button" onClick={() => void speakThroughLiveFlex(lastCoachAnswer).then(ok => setVoiceError(ok ? null : "Approved live Marcus voice is not connected."))}
                      aria-label="Replay Flex answer"
                      className="mt-3 min-h-10 rounded-lg border border-cyan-300/25 px-3 text-xs font-bold text-cyan-100">
                      Replay answer aloud
                    </button>
                  )}
                </div>
              )}
              {voiceError && <p className="mt-2 text-xs text-amber-200">{voiceError}</p>}
              {voiceControlAvailable() ? (
                <>
                  <button
                    type="button"
                    onClick={() => {
                      if (voiceControl.listening) stopListening();
                      else startListening();
                    }}
                    className={`mt-2 min-h-11 w-full rounded-xl border px-3 text-xs font-black uppercase ${
                      voiceControl.listening
                        ? "border-cyan-300/50 bg-cyan-300/15 text-cyan-200"
                        : "border-white/10 bg-white/10 text-white/80"
                    }`}
                  >
                    {voiceControl.listening ? `Stop ${FLEX_NAME} listening` : `Enable ${FLEX_NAME} listening`}
                  </button>
                  <p className="mt-2 text-[11px] leading-relaxed text-white/45">
                    Start or Resume enables hands-free listening with microphone permission. Say “Flex, next exercise” or ask “Flex, what should I eat today?” Plain pause and stop commands also work when Flex is not speaking; address Flex by name to interrupt speech. Android may restart recognition after silence. Your browser may process speech online; background listening is not guaranteed.
                  </p>
                  {voiceControl.heard && (
                    <p className="mt-1 text-[11px] text-cyan-200">
                      Heard: {voiceControl.heard}
                    </p>
                  )}
                  {voiceControl.error && (
                    <p className="mt-1 text-xs text-amber-200">{voiceControl.error}</p>
                  )}
                </>
              ) : (
                <p className="mt-2 text-[11px] text-white/45">
                  Hands-free speech commands are not available in this browser;
                  the on-screen buttons work normally.
                </p>
              )}
              <form
                className="mt-3 flex gap-2"
                onSubmit={(event) => {
                  event.preventDefault();
                  if (submitCoachConversation(flexQuestion)) setFlexQuestion("");
                }}
              >
                <input
                  value={flexQuestion}
                  onChange={(event) => setFlexQuestion(event.target.value)}
                  placeholder="Ask Flex about training, meals or recovery…"
                  aria-label="Ask Flex"
                  className="min-h-11 min-w-0 flex-1 rounded-xl border border-white/10 bg-black/35 px-3 text-xs text-white outline-none placeholder:text-white/35 focus:border-cyan-300/50"
                />
                <button
                  type="submit"
                  disabled={!flexQuestion.trim() || flexThinking}
                  className="min-h-11 rounded-xl bg-cyan-300 px-3 text-xs font-black uppercase text-black disabled:opacity-40"
                >
                  {flexThinking ? "Thinking…" : "Ask Flex"}
                </button>
              </form>
              <p className="mt-1 text-[10px] leading-relaxed text-white/35">
                Typed questions use the same Flex workout context and conversation memory as hands-free voice.
              </p>
            </section>

            <section className="rounded-3xl border border-white/10 bg-white/[.035] p-4">
              <label className="text-[10px] font-black uppercase tracking-[.24em] text-white/50">
                Workout
                <select
                  value={workoutId}
                  disabled={!maySwitchWorkout}
                  onChange={(event) => {
                    if (!maySwitchWorkout) return;
                    const nextWorkout = ALL_V2_WORKOUTS.find((w) => w.id === event.target.value) ??
                      originalWorkoutForToday();
                    setWorkoutId(nextWorkout.id);
                    dispatch({ type: "reset", workout: nextWorkout });
                    setLiveCue(null);
                  }}
                  className="mt-2 min-h-12 w-full rounded-xl border border-white/10 bg-[#111920] px-3 text-sm font-bold text-white"
                >
                  {ALL_V2_WORKOUTS.map((item) => (
                    <option key={item.id} value={item.id}>{item.title} · {item.exercises.length} exercises</option>
                  ))}
                </select>
              </label>
              <p className="mt-2 text-xs text-white/50">{workout.focus}</p>
              <section className="mt-3 rounded-xl border border-cyan-300/30 p-3" aria-label="Flex daily plan">
                <p className="text-sm font-bold">Flex · Today's plan</p>
                <label className="mt-2 block text-xs">How do you feel?
                  <select value={daily.check.readiness} onChange={e=>{const readiness=e.target.value as DailyReadiness;if(readiness==="symptoms"){dispatch({type:"pause"});stopCoachReply();stopMarcusCue();stopMarcusTrainer();stopFridayPremiumCue();stopDetailedExerciseSpeech();interruptLiveFlex();}setState(s=>({...s,flexDailyCheck:{...dailyCheckFor(s.flexDailyCheck,mountainDayKey()),readiness}}));}} className="mt-1 min-h-10 w-full rounded-lg bg-[#111920] border border-white/10 px-2">
                    <option value="unknown">Not checked</option><option value="ready">Ready to review training</option><option value="low-energy">Low energy / need recovery</option><option value="symptoms">Concerning symptoms — stop</option>
                  </select>
                </label>
                <label className="mt-2 block text-xs">Today's focus
                  <select value={daily.check.focus} disabled={session.running} onChange={e=>{const focus=e.target.value as DailyFocus;setState(s=>({...s,flexDailyCheck:{...dailyCheckFor(s.flexDailyCheck,mountainDayKey()),focus}}));}} className="mt-1 min-h-10 w-full rounded-lg bg-[#111920] border border-white/10 px-2">
                    <option value="scheduled">My scheduled program</option><option value="strength">Strength</option><option value="martial arts">Martial arts</option><option value="conditioning">Conditioning</option><option value="mobility">Mobility</option>
                  </select>
                </label>
                <p className="mt-3 font-bold text-sm" role="status">{daily.headline}</p><p className="mt-1 text-xs text-white/75">{daily.detail}</p>
                <p className="mt-2 text-xs text-white/65">{daily.nutrition}</p><p className="mt-2 text-xs text-white/65">{daily.recovery}</p>
                {daily.workoutId && daily.workoutId !== session.workout.id && <button type="button" disabled={session.running || (session.phase!=="ready" && session.phase!=="complete") || (session.phase!=="complete" && session.completedSetIds.length>0)}
                  className="mt-2 min-h-11 rounded-lg bg-cyan-300 px-3 text-xs font-bold text-black disabled:opacity-35"
                  onClick={()=>{const suggested=ALL_V2_WORKOUTS.find(w=>w.id===daily.workoutId);if(!suggested)return;setWorkoutId(suggested.id);dispatch({type:"reset",workout:suggested});setLiveCue("Suggested workout selected. Review before starting.");}}>Select suggested workout</button>}
                {daily.workoutId===session.workout.id && <p className="mt-2 text-xs text-cyan-200">Suggested workout already selected.</p>}
                <details className="mt-3 border-t border-white/10 pt-3"><summary className="cursor-pointer text-sm font-bold">Martial arts practice progression</summary><p className="mt-2 text-xs">Current focus: {martial.current.title}. {martial.current.goal}</p>{martial.stages.map(stage=><div key={stage.title} className="mt-2"><p className="text-xs font-bold">{stage.title}</p>{stage.drills.map(drill=><p key={drill.key} className="text-xs text-white/65">{drill.key.replace(/([A-Z])/g," $1")} · {Math.min(drill.practiceDays,2)}/2 logged practice dates</p>)}</div>)}<p className="mt-2 text-xs text-white/65">{martial.note}</p></details>
                <a href="/nutrition" className="mt-3 inline-block text-xs text-cyan-200 underline">Review your {meals.prefs.meals}-meal plan</a>
              </section>
              <section className="mt-3 rounded-xl border border-white/10 p-3" aria-label="Shared coaching profile">
                <p className="text-sm font-bold">Your Flex coaching profile</p>
                <p className="mt-1 text-xs text-white/65">Strength · martial arts · nutrition · conditioning · mobility · recovery</p>
                <p className="mt-2 text-xs">{shared.todaySessions} completed FLEX session records today. {shared.nutrition.logged ? shared.nutrition.protein + " g protein logged so far." : "No food logged today."}</p>
                <div className="mt-2 flex flex-wrap gap-3 text-xs text-cyan-200">
                  <button type="button" onClick={()=>setEditFlexProfile(!editFlexProfile)}>{editFlexProfile?"Close profile":"Edit goals & equipment"}</button>
                  <a href="/nutrition" className="underline">Nutrition log</a>
                  <a href="/progress" className="underline">Progress</a>
                </div>
                {editFlexProfile && <div className="mt-2 space-y-2">
                  {([{key:"goal",label:"Fitness goals"},{key:"equipment",label:"Available equipment"},{key:"foodPreferences",label:"Food preferences"}] as const).map(field=><label key={field.key} className="block text-xs">{field.label}
                    <textarea maxLength={300} value={appState.flexProfile?.[field.key] ?? ""} onChange={event=>{const value=event.target.value;setState(s=>({...s,flexProfile:{...normalizeFlexProfile(s.flexProfile),[field.key]:value}}));}} className="mt-1 w-full rounded-lg border border-white/10 bg-[#111920] p-2" />
                  </label>)}
                </div>}
              </section>
              {!session.running && <div className="mt-3"><LockedMediaPreview /></div>}
              {savedSupersets.length > 0 && (
                <button type="button" aria-pressed={session.supersetPairs.length > 0}
                  disabled={session.running || session.phase !== "ready" || session.completedSetIds.length > 0}
                  onClick={() => dispatch({ type: "configure-supersets", pairs: session.supersetPairs.length ? [] : savedSupersets })}
                  className="mt-2 min-h-11 w-full rounded-lg border border-cyan-300/30 px-3 text-xs font-bold disabled:opacity-40">
                  {session.supersetPairs.length ? "Saved supersets enabled" : "Use saved supersets"}
                </button>
              )}
              {session.supersetPairs.length > 0 && (
                <p className="mt-2 text-xs text-cyan-200">Paired rounds: {session.supersetPairs.length}. Rest after the second movement; review as required by your training profile.</p>
              )}
              {session.workout.exercises.some((item) => !approvedCoachMedia(item)) && (
                <p role="status" className="mt-2 text-xs text-amber-200">
                  Approved moving demos still missing: {session.workout.exercises
                    .filter((item) => !approvedCoachMedia(item))
                    .map((item) => item.name).join(", ")}. These exercises remain in your workout.
                </p>
              )}
              <div className="mt-3 space-y-1">
                {session.workout.exercises.map((item, index) => {
                  const approved = Boolean(approvedCoachMedia(item));
                  const recovered = !approved ? recoveredMotionFor(item) : undefined;
                  const selected = index === session.exerciseIndex;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      disabled={session.supersetPairs.length > 0}
                      onClick={() => dispatch({ type: "select-exercise", exerciseIndex: index })}
                      className={`flex min-h-11 w-full items-center justify-between gap-2 rounded-xl px-3 text-left text-xs ${
                        selected ? "bg-cyan-300/15 text-cyan-100" : "bg-black/25 text-white/65"
                      }`}
                    >
                      <span>{index + 1}. {item.name}{session.supersetPairs.some((pair) => pair.a === item.id || pair.b === item.id) ? " · paired" : ""}</span>
                      {approved ? (
                        <Check className="size-4 shrink-0 text-emerald-300" />
                      ) : recovered ? (
                        <span className="shrink-0 rounded-full bg-amber-300/10 px-2 py-1 text-[9px] font-black text-amber-200">Identity review</span>
                      ) : (
                        <span className="shrink-0 rounded-full border border-white/10 px-2 py-1 text-[9px] font-black text-white/45">Motion pending</span>
                      )}
                    </button>
                  );
                })}
              </div>
            </section>

            {exercise?.category === "strength" && (
              <section className="rounded-3xl border border-white/10 bg-white/[.035] p-4">
                <p className="text-[10px] font-black uppercase tracking-[.24em] text-white/50">
                  Load · warm-up · working sets
                </p>
                <label className="mt-3 block text-xs font-bold text-white/70">
                  Target working weight
                  <div className="mt-2 flex items-center gap-2">
                    <input
                      type="number"
                      min="0"
                      inputMode="decimal"
                      value={targetWeight || ""}
                      onChange={(e) => dispatch({
                        type: "set-target-weight",
                        exerciseId: exercise.id,
                        weight: Math.max(0, Number(e.target.value) || 0),
                      })}
                      className="min-h-11 w-full rounded-xl border border-white/10 bg-[#111920] px-3 text-base font-black"
                      placeholder="Enter target weight"
                    />
                    <span className="text-sm font-black text-white/50">lb</span>
                  </div>
                </label>
                {warmups.length > 0 && (
                  <div className="mt-3 space-y-1">
                    {warmups.map((step) => (
                      <div key={step.label} className="flex items-center justify-between gap-3 rounded-lg bg-black/20 px-3 py-2">
                        <div>
                          <p className="text-xs font-bold">{step.label}</p>
                          <p className="text-[10px] text-white/45">
                            {step.percent === null ? "Easy set" : `${step.percent}%`} · {step.reps} reps
                          </p>
                        </div>
                        <span className="text-sm font-black text-cyan-300">
                          {step.weight === null ? "Light" : `${step.weight} lb`}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
                {session.mode === "manual" && (
                  <div className="mt-4 border-t border-white/10 pt-3">
                    <p className="text-[10px] font-black uppercase tracking-[.24em] text-white/50">Actual sets</p>
                    <div className="mt-2 space-y-2">
                      {Array.from({ length: exercise.sets }, (_, index) => {
                        const entry = setEntries[index];
                        return (
                          <div key={index} className="grid grid-cols-[24px_1fr_auto] items-center gap-2">
                            <span className="text-xs font-black">{index + 1}</span>
                            <input
                              type="number"
                              min="0"
                              inputMode="numeric"
                              value={entry?.reps ?? ""}
                              onChange={(e) => dispatch({
                                type: "set-reps", exerciseId: exercise.id, setIndex: index,
                                reps: e.target.value === "" ? null : Math.max(0, Number(e.target.value)),
                              })}
                              className="min-h-10 min-w-0 rounded-xl border border-white/10 bg-[#111920] px-3 text-sm"
                              placeholder="Actual reps"
                            />
                            <button
                              type="button"
                              onClick={() => dispatch({
                                type: "set-form", exerciseId: exercise.id, setIndex: index,
                                cleanForm: entry?.cleanForm === true ? false : true,
                              })}
                              className={`min-h-10 rounded-xl px-3 text-[10px] font-black ${
                                entry?.cleanForm === true
                                  ? "bg-emerald-400 text-black"
                                  : entry?.cleanForm === false
                                    ? "bg-amber-300 text-black"
                                    : "bg-white/10 text-white/60"
                              }`}
                            >
                              {entry?.cleanForm === true ? "Clean" : entry?.cleanForm === false ? "Form broke" : "Form?"}
                            </button>
                          </div>
                        );
                      })}
                    </div>
                    {progression && (
                      <div className="mt-3 rounded-xl bg-cyan-300/10 p-3">
                        <p className="text-xs font-black uppercase text-cyan-300">
                          Next workout: {progression.action}
                        </p>
                        <p className="mt-1 text-sm">{progression.reason}</p>
                      </div>
                    )}
                  </div>
                )}
              </section>
            )}

            <p className="px-2 pb-4 text-[11px] leading-relaxed text-white/40">
              On-device visual feedback is limited to reliably visible body positions.
              Camera tracking does not verify weight, impact, foot pivot, or injury risk.
              The approved 3D character and remaining exercise animations are still being produced.
            </p>
          </aside>
        </div>
      </div>
      {showOpening && (
        <WorkoutOpeningScene
          starting={openingStarting}
          athletePortrait={athletePortrait}
          onChooseAthlete={() => athletePicker.current?.click()}
          onStart={() => void startFromOpening()}
        />
      )}
    </main>
  );
}
