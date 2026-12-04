import { createFileRoute, useLocation } from "@tanstack/react-router";
import { useCallback, useEffect, useMemo, useReducer, useRef, useState, useSyncExternalStore } from "react";
import {
  Check, Eye, Glasses, Hand, Mic, MicOff, Pause, Play,
  RotateCcw, SkipForward, UserRound, Volume2, VolumeX,
} from "lucide-react";
import { CoachMotion } from "@/components/CoachMotion";
import { coachMotionFor, COACH_REFERENCE } from "@/data/coach-identity";
import type { BoxingSnapshot, BoxingStance } from "@/v2/boxing-form";
import { askLiveCoach } from "@/lib/coach-talk";
import { answerFlexLocal } from "@/lib/flex-local-advice";
import { FLEX_NAME, FLEX_VOICE_NAME } from "@/lib/coach-persona";
import { useCoachSpeaking } from "@/lib/coach-voice";
import { metricsSnapshot, startCamera, stopCamera } from "@/lib/vision/camera";
import { patternFor } from "@/lib/vision/patterns";
import {
  repsIn, setCommandHandler, setConversationHandler, startListening,
  stopListening, submitCoachConversation, useVoiceControl, voiceControlAvailable, weightIn, setStrictWorkoutCommands,
} from "@/lib/voice-commands";
import { V2_VIEWPOINTS, viewpointFor } from "@/v2/catalog";
import { ORIGINAL_WEEK_WORKOUTS, originalWorkoutForToday } from "@/v2/original-week-workouts";

import { useApp, setState } from "@/lib/store";
import { GYM_EQUIPMENT, equipmentStatus, equipmentNeeds, regularLoadPolicy, type GymEquipmentStatus, type LegTrainingMode } from "@/v2/gym-profile";
import { restoreSavedSession } from "@/v2/saved-session";
import { workoutsForApp } from "@/v2/unified-workouts";
import { SCREENSHOT_WORKOUTS, screenshotWorkout, screenshotMediaReady } from "@/v2/screenshot-workouts";
import { READY_VIDEO_WORKOUTS } from "@/v2/ready-workout-programs";
import { speakCastCoach } from "@/v2/cast-coach-voice";
import { claimMarcusOwnerPairingLink } from "@/lib/marcus-live-client";
import { sceneForSession, exerciseScene, sceneAudio, workoutFootageLane, COOLDOWN_SCENE, trainingSessionReducer as v2SessionReducer } from "@/v2/training-scenes";
import { playMarcusCue, preloadMarcusAudio, stopMarcusCue } from "@/v2/marcus-cue-audio";
import {
  unlockRecordedCoachAudio,
  recordedCoachAudioBusy,
  recordedCoachSpeaking,
  subscribeRecordedCoachSpeech,
  playRecordedCoachAudio,
  stopRecordedCoachAudio,
} from "@/v2/recorded-coach-player";
import { speakDetailedExercise, speakDetailedExerciseWhenReady, stopDetailedExerciseSpeech } from "@/v2/detailed-exercise-speech";
import { playFridayPremiumCue, preloadFridayPremiumCue, stopFridayPremiumCue, hasFridayPremiumCue } from "@/v2/friday-premium-voice";
import { playMarcusTrainer, stopMarcusTrainer } from "@/v2/marcus-trainer-audio";
import { coachReplySpeaking, stopCoachReply, subscribeCoachReplySpeech } from "@/v2/coach-reply-speech";
import { V2TrainingCamera } from "@/v2/training-camera";
import { V2LiveHeartRate } from "@/v2/live-heart-rate";
import { M3GymRenderer } from "@/v2/renderer";
import { motionFrameMayAdvance } from "@/v2/playback-gate";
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
import { recommendProgression, warmupPlanFor } from "@/v2/progression";
import { createV2Session } from "@/v2/session";
import type { V2Mode, V2Session } from "@/v2/types";

export const Route = createFileRoute("/v2")({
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
  const { searchStr } = useLocation();
  const urlSearch = new URLSearchParams(searchStr);
  const directGlasses = urlSearch.get("display") === "glasses";
  const directProjection = directGlasses || urlSearch.get("focus") === "1" || urlSearch.get("display") === "1";
  const appState = useApp();
  const ALL_V2_WORKOUTS = useMemo(()=>[...SCREENSHOT_WORKOUTS,...workoutsForApp(appState)],[appState.savedWorkouts,appState.days]);
  const workoutById = (id:string|null|undefined)=>ALL_V2_WORKOUTS.find(w=>w.id===id);
  // New sessions open the ORIGINAL plan for today, not the shortened V2 showcase.
  // Paused older sessions are still restored below and can be resumed safely.
  // Use the explicitly requested workout on the FIRST render. Glasses and
  // phone deep links must never flash today's unrelated default exercise.
  const [workoutId, setWorkoutId] = useState(() =>
    ALL_V2_WORKOUTS.find(w => w.id === urlSearch.get("workout"))?.id ?? ALL_V2_WORKOUTS.find(w => workoutFootageLane(w.id) === "no-cast" && w.id === originalWorkoutForToday().id)?.id ?? "ready-no-cast-push"
  );
  const workout = useMemo(
    () => ALL_V2_WORKOUTS.find((w) => w.id === workoutId) ?? ALL_V2_WORKOUTS[0],
    [workoutId],
  );
  const [session, dispatch] = useReducer(v2SessionReducer, workout, createV2Session);
  const [hydrated, setHydrated] = useState(false);
  useEffect(()=>{claimMarcusOwnerPairingLink()},[]);
  const [visualStopped, setVisualStopped] = useState(false);
  // A timer must not count an exercise before the exact moving clip renders.
  const [motionReadyKey, setMotionReadyKey] = useState("");
  const [activeMotionKey, setActiveMotionKey] = useState("");
  const [clearance, setClearance] = useState([false, false, false]);
  const [legTrainingMode,setLegTrainingMode]=useState<LegTrainingMode>("light");
  const [newGymItem,setNewGymItem]=useState("");
  const updateGymItem=(id:string,status:GymEquipmentStatus)=>setState(s=>({...s,flexGymEquipment:{...s.flexGymEquipment,[id]:status}}));
  const changeLegTrainingMode=(mode:LegTrainingMode)=>{
    if(session.running||workoutFootageLane(session.workout.id)==="cast"||mode===legTrainingMode)return;
    const original=workoutById(session.workout.id);
    if(!original||original.exercises.map(e=>e.id).join("|")!==session.workout.exercises.map(e=>e.id).join("|"))return;
    if(mode==="clinician-cleared"&&!window.confirm("Only choose this when your clinician has explicitly cleared your return to increased leg resistance. This is not a medical clearance. Previous heavy targets will not be reused."))return;
    const weights={...session.targetWeights};
    for(const e of original.exercises)if(e.limitedLegLoading)delete weights[e.id];
    dispatch({type:"restore",session:{...session,workout:regularLoadPolicy(original,mode),running:false,targetWeights:weights}});
    setLegTrainingMode(mode);setClearance([false,false,false]);
    stopMarcusTrainer();stopMarcusCue();stopDetailedExerciseSpeech();stopRecordedCoachAudio("trainer-scene");
  };
  const cleared = !session.workout.requiresClearance || clearance.every(Boolean);
  const chooseWorkout = (id: string) => {
    const next = workoutById(id);
    if (!next) return;
    if (session.running) dispatch({type:"pause"});
    loadWorkout(id);
  };
  const loadWorkout = (id: string) => {
    const next = workoutById(id); if (!next) return;
    stopRecordedCoachAudio("trainer-scene"); stopMarcusCue(); stopFridayPremiumCue(); stopDetailedExerciseSpeech();
    stopRecordedCoachAudio("trainer-scene");
    let restored:V2Session|null=null;
    try {restored=restoreSavedSession(window.localStorage.getItem(V2_LOCAL_SAVE+":"+id),next,mountainDayKey());} catch { /* optional local history */ }
    setVisualStopped(false);
    setLegTrainingMode("light"); setWorkoutId(id); if(restored)dispatch({type:"restore",session:restored});else dispatch({type:"reset", workout:next}); setClearance([false,false,false]); setSetupOpen(Boolean(next.requiresClearance)); setLiveCue(null); setVoiceError(null);
    const address=new URL(window.location.href); address.searchParams.set("workout",id);
    window.history.replaceState(window.history.state,"",address.pathname+address.search+address.hash);
  };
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
  const [liveCue, setLiveCue] = useState<string | null>(null);
  // Conversation transcripts belong beside the workout, never as subtitles
  // covering the moving coach. Preserve answers when an exercise cue changes.
  const [lastCoachQuestion, setLastCoachQuestion] = useState<string | null>(null);
  const [lastCoachAnswer, setLastCoachAnswer] = useState<string | null>(null);
  const [flexQuestion, setFlexQuestion] = useState("");
  const [voiceError, setVoiceError] = useState<string | null>(null);
  const [audioTest, setAudioTest] = useState<"idle"|"playing"|"failed">("idle");
  const testCoachAudio = async () => {
    unlockRecordedCoachAudio();
    setVoiceOn(true);
    stopMarcusTrainer(); stopMarcusCue(); stopDetailedExerciseSpeech(); stopRecordedCoachAudio("trainer-scene"); stopRecordedCoachAudio("audio-test");
    setVoiceError(null);
    const started = await playRecordedCoachAudio("/media/marcus-trainer/voiceOn.mp3","audio-test");
    setAudioTest(started?"playing":"failed");
  };
  // Hide secondary settings without losing workout/session state or the exact approved media.
  // Initialize from the routed URL before paint, so direct RayNeo links never
  // flash the standard phone coach or depend on hydration/effect timing.
  const [projectionFocus, setProjectionFocus] = useState(directProjection);
  // RayNeo uses USB-C DisplayPort as a wearable screen, not a glasses-owned AI rig.
  // Glasses and Coach share the same live workout, scene and safety state.
  const [glassesMode, setGlassesMode] = useState(directGlasses);
  const [toolsOpen, setToolsOpen] = useState(false);
  // The selectors and clinical safety checklist remain available, not mounted
  // over the actual exercise video. Recovery opens the checklist by default.
  const [setupOpen, setSetupOpen] = useState(() => Boolean(session.workout.requiresClearance));
  const [projectionSettingsOpen, setProjectionSettingsOpen] = useState(false);
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const requestedGlasses = params.get("display") === "glasses";
    const requested = (params.get("focus") === "1" || params.get("display") === "1" || requestedGlasses);
    if (requestedGlasses) setGlassesMode(true);
    let remembered = false;
    try { remembered = window.localStorage.getItem("m3-flex-projection-focus-v1") === "1"; }
    catch { /* preferences are optional */ }
    if (requested || remembered) setProjectionFocus(true);
  }, []);
  const changeProjectionFocus = (enabled: boolean, glassesDisplay = false) => {
    setProjectionFocus(enabled);
    setGlassesMode(enabled && glassesDisplay);
    setProjectionSettingsOpen(false);
    // Do not replace the chosen workout or exercise when switching displays.
    if (enabled) dispatch({ type: "set-mode", mode: glassesDisplay ? "glasses" : "coach" });
    else dispatch({ type: "set-mode", mode: "coach" });
    try { window.localStorage.setItem("m3-flex-projection-focus-v1", enabled ? "1" : "0"); }
    catch { /* preview still works */ }
    const address = new URL(window.location.href);
    address.searchParams.delete("focus");
    address.searchParams.delete("display");
    if (enabled && glassesDisplay) address.searchParams.set("display", "glasses");
    else if (enabled) address.searchParams.set("focus", "1");
    window.history.replaceState(window.history.state, "", address.pathname + address.search + address.hash);
  };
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
  const replySpeaking = useSyncExternalStore(subscribeCoachReplySpeech, coachReplySpeaking, () => false);
  const receiveBoxing = useCallback((snapshot: BoxingSnapshot) => { latestBoxing.current = snapshot; }, []);
  const reportRound = useCallback((report: string) => { setRoundFeedback(report); }, []);

  useEffect(() => {
    if (!hydrated) return;
    preloadMarcusAudio();
    setAthletePortrait(readAthletePortrait());
    // The shared app entrance already ran; every workout opens the same screen.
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
      const requested = workoutById(new URLSearchParams(window.location.search).get("workout"));
      const globalRaw=window.localStorage.getItem(V2_LOCAL_SAVE);
      let savedId:string|undefined;
      try {savedId=JSON.parse(globalRaw??"null")?.workoutId;} catch { /* corrupt entry ignored */ }
      const saved=workoutById(savedId);
      const selected=requested??(saved&&workoutFootageLane(saved.id)==="no-cast"?saved:undefined)??workoutById(originalWorkoutForToday().id)??workoutById("ready-no-cast-push")!;
      const raw=window.localStorage.getItem(V2_LOCAL_SAVE+":"+selected.id)??globalRaw;
      const restored=restoreSavedSession(raw,selected,mountainDayKey());
      setWorkoutId(selected.id);
      if(restored)dispatch({type:"restore",session:restored});else dispatch({type:"reset",workout:selected});
    } catch {
      // Storage may be unavailable; use the in-memory session in that case.
    }
    setHydrated(true);
  }, []);

  useEffect(() => {
    if (!hydrated) return;
    try {
      const snapshot=JSON.stringify({
        version: 2,
        savedOn: mountainDayKey(),
        workoutId: session.workout.id,
        session: { ...session, running: false },
      });
      window.localStorage.setItem(V2_LOCAL_SAVE,snapshot);
      window.localStorage.setItem(V2_LOCAL_SAVE+":"+session.workout.id,snapshot);
    } catch {
      // Private-browsing/storage restrictions must never prevent training.
    }
  }, [session, hydrated]);

  const expectedMotionKey = [
    session.workout.id, session.exerciseIndex, session.setIndex, session.phase,
  ].join(":");
  const motionRequired = Boolean(sceneForSession(session).media);
  const motionReadyForTick = motionFrameMayAdvance({
    mediaRequired: motionRequired,
    expectedKey: expectedMotionKey,
    decodedKey: motionReadyKey,
    playingKey: activeMotionKey,
  });

  useEffect(() => {
    if (!session.running || !motionReadyForTick) return;
    const timer = window.setInterval(() => dispatch({ type: "tick" }), 1000);
    return () => window.clearInterval(timer);
  }, [session.running, motionReadyForTick]);

  useEffect(() => {
    setLiveCue(null);
  }, [session.exerciseIndex, session.workout.id]);

  useEffect(() => {
    setStrictWorkoutCommands(true);
    return () => setStrictWorkoutCommands(false);
  }, []);
  useEffect(() => () => {
    stopMarcusCue();
    stopListening();
    stopDetailedExerciseSpeech();
    stopRecordedCoachAudio("trainer-scene");
    stopFridayPremiumCue();
  }, []);

  const exercise = session.workout.exercises[session.exerciseIndex];
  const viewpoint = viewpointFor(session.mode);
  const lane = workoutFootageLane(session.workout.id);
  const media = exerciseScene(exercise,lane);
  const resolvedScene = sceneForSession(session);
  const failedVideoUrls=useRef(new Set<string>());
  const mediaFailed = useCallback(() => {
    const failed=sceneForSession(session).media?.url;
    if(failed)failedVideoUrls.current.add(failed);
    dispatch({type:"pause"});
    if(session.phase==="rest"||session.phase==="transition"||session.phase==="complete"){
      setVisualStopped(true);
      setVoiceError("The approved rest or cooldown film is unavailable; session paused. No unrelated film was used.");
      return;
    }
    // No missing clip can advance the rep counter or substitute another outfit.
    // Skip an unplayable stage only in its existing program and remain paused.
    if(screenshotWorkout(session.workout.id)) {
      setVisualStopped(true);
      setVoiceError("Original workout preserved. Matching video unavailable; paused without skipping or counting sets.");
      return;
    }
    const next=session.workout.exercises.findIndex((item,index)=>{
      const media=exerciseScene(item,workoutFootageLane(session.workout.id));
      return index>session.exerciseIndex && !!media?.url && !failedVideoUrls.current.has(media.url);
    });
    if(next>=0){
      dispatch({type:"select-exercise",exerciseIndex:next});
      setVisualStopped(false);
      setVoiceError("Unavailable video skipped. No reps counted. The next matching exercise is selected; tap Start when ready.");
    }else{
      setVisualStopped(true);
      setVoiceError("This source video is unavailable. No blank video, wrong outfit or unrelated movement will be substituted.");
    }
  },[session]);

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
    targetWeight > 0
      ? recommendProgression({
          exercise,
          currentWeight: targetWeight,
          results: completedResults,
          previousTopRangeStreak: 0,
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
    stopRecordedCoachAudio("audio-test");
    stopMarcusTrainer();
    stopMarcusCue();
    stopFridayPremiumCue();
    stopDetailedExerciseSpeech();
    stopRecordedCoachAudio("trainer-scene");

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
      message = `Rest ${exercise.restSeconds} seconds. Reset your breathing and prepare for set ${session.setIndex + 1}.`;
    } else if (session.phase === "transition") {
      const setWord = exercise.sets === 1 ? "set" : "sets";
      message = `Rest ${session.phaseSecondsLeft ?? 8} seconds. Next: ${exercise.name}. ${exercise.sets} ${setWord}, ${exercise.reps ?? `${exercise.seconds ?? 30} seconds`}. ${setupCue}`;
    } else if (session.phase === "complete") {
      message = "Workout complete. Good work finishing your session.";
    }

    if (message) {
      if (session.phase==="work" && exercise.limitedLegLoading) message = "Light leg loading only. Stay within your permitted range and resistance. " + message;
      setLiveCue(message);
      if (voiceOn) {
        let cancelled = false;
        const controller = new AbortController();
        const announce = async () => {
          const sceneVoice = sceneAudio(exercise,lane);
          const started = session.phase === "complete" && workoutFootageLane(session.workout.id)!=="no-cast" && COOLDOWN_SCENE.audioUrl
            ? await playRecordedCoachAudio(COOLDOWN_SCENE.audioUrl, "trainer-scene")
            : session.phase === "work" && sceneVoice ? await playRecordedCoachAudio(sceneVoice, "trainer-scene")
            : session.phase === "work" && lane==="cast" && exercise.motionKey.startsWith("cast-")
              ? await speakCastCoach(exercise,controller.signal).catch(()=>false)
            : session.phase === "work" && lane==="no-cast"
            ? await playMarcusTrainer(exercise.motionKey, session.setIndex === 0 ? "full" : session.setIndex % 2 === 1 ? "movement" : "breathing")
            : session.phase === "transition" && lane==="no-cast"
              ? await playMarcusTrainer(exercise.motionKey, "name")
              : await speakDetailedExerciseWhenReady(message);
          if (cancelled) return;
          setVoiceError(started ? null : "Coach audio could not play. Tap Replay exercise coaching or enable the voice again.");
        };
        void announce();
        return () => {
          cancelled = true;
          controller.abort();
          stopMarcusTrainer();
          stopFridayPremiumCue();
          stopDetailedExerciseSpeech();
    stopRecordedCoachAudio("trainer-scene");
          stopMarcusCue();
          stopRecordedCoachAudio("trainer-scene");
        };
      }
    }
  }, [
    session.workout.id, session.exerciseIndex, session.setIndex,
    session.phase, session.running, voiceOn, exercise?.id,
  ]);

  // Brief reminders during the set; never infer unseen reps or form.
  useEffect(() => {
    if (!session.running || !exercise || !["work", "rest", "transition"].includes(session.phase)) return;
    const key = `${session.workout.id}:${session.exerciseIndex}:${session.setIndex}:${session.phase}`;
    if (coachingClock.current.key !== key) {
      coachingClock.current = { key, start: session.elapsedSeconds, last: "" };
      return;
    }
    const elapsed = session.elapsedSeconds - coachingClock.current.start;
    let checkpoint = "";
    let message = "";
    if ((session.phase === "rest" || session.phase === "transition") && session.phaseSecondsLeft === 5) {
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
        if (lane === "no-cast") void playMarcusTrainer(exercise.motionKey, Math.floor(elapsed / 30) % 2 === 0 ? "movement" : "breathing");
        else if (sceneAudio(exercise,lane)) void playRecordedCoachAudio(sceneAudio(exercise,lane)!, "trainer-scene");
      } else speakDetailedExercise(message);
    }
  }, [session.elapsedSeconds, session.running, session.phaseSecondsLeft, session.phase, session.setIndex, session.exerciseIndex, session.workout.id, exercise, voiceOn]);

  // The existing speech recognizer manages Android microphone restarts and
  // ignores the coach's own spoken responses. Workout state remains authoritative.
  useEffect(() => {
    setCommandHandler((command, phrase) => {
      if (!cleared && ["start","resume","completeSet","next"].includes(command)) { setLiveCue("Confirm your existing seated-exercise clearance before starting."); return; }
      switch (command) {
        case "start":
        case "resume":
          setVisualStopped(false);
          dispatch({ type: "start" });
          setLiveCue("Workout resumed.");
          return;
        case "pause":
          stopCoachReply();
          stopMarcusCue();
          stopFridayPremiumCue();
          stopDetailedExerciseSpeech();
    stopRecordedCoachAudio("trainer-scene");
          dispatch({ type: "pause" });
          setLiveCue("Workout paused.");
          return;
        case "completeSet": {
          if (session.phase !== "work") {
            setLiveCue("You are already between sets. The workout will continue automatically.");
            return;
          }
          const observed = metricsSnapshot();
          if (exercise?.category === "strength" &&
              observed && observed.confidence >= 0.65 && observed.reps > 0) {
            dispatch({
              type: "set-reps", exerciseId: exercise.id,
              setIndex: session.setIndex, reps: observed.reps,
            });
          }
          dispatch({ type: "complete-set", expectedExerciseIndex: session.exerciseIndex, expectedSetIndex: session.setIndex });
          setLiveCue("Set complete. Keep moving with the coach.");
          return;
        }
        case "next":
        case "skip":
          // Explicit next/skip remains available, but ordinary set completion
          // should use the hands-free "done" command.
          if (session.phase !== "work") {
            setLiveCue("You are already between sets. The workout will continue automatically.");
            return;
          }
          dispatch({ type: "complete-set", expectedExerciseIndex: session.exerciseIndex, expectedSetIndex: session.setIndex });
          return;
        case "previous":
          dispatch({
            type: "select-exercise",
            exerciseIndex: Math.max(0, session.exerciseIndex - 1),
          });
          return;
        case "repeat": {
          const exactAudio = sceneAudio(exercise,lane);
          stopRecordedCoachAudio("trainer-scene");
          stopMarcusCue(); stopMarcusTrainer(); stopFridayPremiumCue(); stopDetailedExerciseSpeech();
          interruptLiveFlex();
          setLiveCue(exercise?.cues.join(". ") ?? "Select an exercise first.");
          if (voiceOn && exercise) {
            if (exactAudio) void playRecordedCoachAudio(exactAudio, "trainer-scene");
            else if (lane==="no-cast" && !exercise.sceneId && !exercise.motionKey.startsWith("cast-")) void playMarcusTrainer(exercise.motionKey);
          }
          return;
        }
        case "showDemo":
          dispatch({ type: "set-mode", mode: "coach" });
          return;
        case "cameraOn":
          void startCamera(patternFor(exercise?.motionKey) ?? patternFor(exercise?.id));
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
    stopRecordedCoachAudio("trainer-scene");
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
          stopCoachReply();
          setVoiceOn(false);
          stopMarcusCue();
          stopDetailedExerciseSpeech();
    stopRecordedCoachAudio("trainer-scene");
          stopFridayPremiumCue();
          return;
        case "unmuteCoach":
          lastDirectedCue.current = "";
          setVoiceOn(true);
          unlockRecordedCoachAudio();
          setLiveCue(`${FLEX_NAME}'s ${FLEX_VOICE_NAME} voice is on. Detailed coaching remains on screen.`);
          return;
        case "end":
          stopCoachReply();
          stopMarcusCue();
          stopFridayPremiumCue();
          stopDetailedExerciseSpeech();
    stopRecordedCoachAudio("trainer-scene");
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
    stopRecordedCoachAudio("trainer-scene");
      stopCoachReply();
      interruptLiveFlex();

      const metrics = metricsSnapshot();
      const boxer = exercise?.category === "boxing" ? latestBoxing.current : null;
      const boxerReliable = Boolean(boxer && boxer.confidence >= 0.65);
      const currentResult = exercise ? session.setResults[exercise.id]?.[session.setIndex] : undefined;
      const dialogueBefore = coachDialogue.current.slice(-8);
      const next = session.workout.exercises[session.exerciseIndex + 1];
      const context = {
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
        cues: exercise?.cues,
        restRemainingSeconds: session.phase === "rest" ? session.phaseSecondsLeft ?? undefined : undefined,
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
      // Home, nutrition and live training use the same existing local facts.
      const sharedReply = answerFlexLocal(phrase, appState);
      const fromShared = sharedReply.category === "safety" ||
        /\b(daily plan|meal plan|meals per day|meal budget|what.*(?:train|workout).*today|today's workout|eat|food|nutrition|meal|protein|macros?|calories|hydration|water)\b/i.test(phrase);
      const response = fromShared && sharedReply.category !== "help"
        ? Promise.resolve(sharedReply.text) : askLiveCoach(phrase, context);
      if (sharedReply.category === "safety") {
        dispatch({type:"pause"});
        setVisualStopped(true);
      }
      void response
        .then(async (reply) => {
          const observed = boxerReliable && boxer
            ? boxer.lastCorrection ||
              ("The camera recorded " + boxer.leadPunches + " completed lead-hand cycles and " +
              boxer.rearPunches + " rear-hand cycles. I cannot verify impact or hidden foot pivot.")
            : null;
          const line = reply || (/\b(form|camera|technique)\b/i.test(phrase) ? observed : null) ||
            "The conversation service did not answer. Try asking again; workout commands and recorded instructions still work.";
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
              "Marcus’s approved live voice is unavailable. His answer is shown here; no substitute voice was used.");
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
    session.exerciseIndex, session.workout, session.phase,
    session.setIndex, session.phaseSecondsLeft, appState, cleared, exercise?.id, exercise?.motionKey,
    exercise?.name, exercise?.sets, exercise?.reps, targetWeight, voiceOn,
  ]);

  const toggleVoice = async () => {
    if (voiceOn) {
      stopCoachReply();
      stopMarcusCue();
      stopDetailedExerciseSpeech();
    stopRecordedCoachAudio("trainer-scene");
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
    stopRecordedCoachAudio("audio-test");
    if (session.running) {
      stopMarcusTrainer();
      stopMarcusCue();
      stopFridayPremiumCue();
      stopDetailedExerciseSpeech();
    stopRecordedCoachAudio("trainer-scene");
      dispatch({ type: "pause" });
      return;
    }

    if (!cleared) { setLiveCue("Confirm your seated-exercise clearance below before starting."); return; }
    // A Start/Resume tap is a browser-approved user gesture. Use it to keep
    // coach audio unlocked across Coach, Shadow, Manual and Glasses scenes.
    unlockRecordedCoachAudio();
    setVisualStopped(false);
    if (voiceControlAvailable() && !voiceControl.listening) startListening();
    lastDirectedCue.current = "";
    dispatch({ type: "start" });
  };

  const startFromOpening = async () => {
    if (openingStarting) return;
    if (!cleared) {dismissOpening();setSetupOpen(true);setVoiceError("Confirm this workout\u2019s exercise-specific medical clearance before starting.");return;}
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

  const totalExercises = session.workout.exercises.length;
  const currentExerciseNumber = Math.min(session.exerciseIndex + 1, Math.max(1, totalExercises));
  const exerciseProgress = session.phase === "complete"
    ? 100 : Math.round(100 * session.exerciseIndex / Math.max(totalExercises, 1));
  const nextExerciseName = session.workout.exercises[session.exerciseIndex + 1]?.name;
  const noCastLane = workoutFootageLane(session.workout.id) === "no-cast";
  const stageTitle = session.phase === "complete" ? (noCastLane ? "Workout complete" : "Cooldown breathing")
    : session.phase === "rest" || session.phase === "transition" ? "Rest · breathe" : exercise?.name ?? "";
  const showCoach = true;
  const glasses = false;
  const stageMedia = resolvedScene.media;
  const noCastIdlePhase = noCastLane && (session.phase === "rest" || session.phase === "transition" || session.phase === "complete");
  const stableCoachFraming = true;
  const stagePreloadUrl = noCastLane ? media?.url : (session.phase === "rest" || session.phase === "transition" ? media?.url : COOLDOWN_SCENE.url);
  // Preview the exact moving exercise even before Start; do not log timed sets.
  // All videos start muted in preview so phone autoplay policy does not block them.
  const videoPlaying = !visualStopped &&
    (resolvedScene.playing || (session.phase === "ready" && Boolean(stageMedia)));
  const videoRate = 1;
  const realTimeRigReady = noCastLane && !exercise?.sceneId && session.phase === "work" && hasApprovedRealTimeCoach(exercise?.motionKey);
  const flexPresence = resolveFlexPresence({
    thinking: flexThinking,
    speaking: liveSpeechPlaying || recordedSpeechPlaying || liveProviderSpeaking,
    demonstrating: Boolean(stageMedia && videoPlaying),
    listening: voiceControl.listening,
  });

  const selectorPanel = (
    <section data-testid="unified-workout-selectors" className="my-3 grid grid-cols-2 gap-2 rounded-2xl bg-[#111820] p-3">
      <label className="col-span-2 text-xs font-semibold text-white/60">Workout
        <select aria-label="Workout" value={session.workout.id} onChange={e=>chooseWorkout(e.target.value)} className="mt-1 min-h-11 w-full rounded-xl border border-white/15 bg-[#080b0f] px-3 text-sm text-white">
          <optgroup label="YOUR FIVE IMPORTED ROUTINES · NO CAST">
            {SCREENSHOT_WORKOUTS.map(w=><option key={w.id} value={w.id}>{w.title} · {screenshotMediaReady(w)}/{w.exercises.length} video-ready</option>)}
          </optgroup>
          <optgroup label="REGULAR WORKOUTS · NO CAST">
            {ALL_V2_WORKOUTS.filter(w=>workoutFootageLane(w.id)==="no-cast"&&!screenshotWorkout(w.id)).map(w=><option key={w.id} value={w.id}>{w.title}</option>)}
          </optgroup>
          <optgroup label="CAST RECOVERY · SEPARATE WORKOUTS">
            {ALL_V2_WORKOUTS.filter(w=>workoutFootageLane(w.id)==="cast").map(w=><option key={w.id} value={w.id}>{w.title}</option>)}
          </optgroup>
        </select>
      </label>
      {screenshotWorkout(session.workout.id) && <p className="col-span-2 text-xs text-amber-100" data-testid="screenshot-workout-status">{screenshotMediaReady(session.workout)} of {session.workout.exercises.length} matching videos available. All {session.workout.exercises.reduce((n,e)=>n+e.sets,0)} prescribed sets preserved. Reps and weights were not in the screenshots; confirm before exercising. Missing videos are blocked, not silently skipped.</p>}
      <label className="min-w-0 text-xs font-semibold text-white/60">Exercise
        <select aria-label="Exercise" value={session.exerciseIndex} onChange={e=>{stopRecordedCoachAudio("trainer-scene");dispatch({type:"select-exercise",exerciseIndex:Number(e.target.value)});}} className="mt-1 min-h-11 w-full rounded-xl border border-white/15 bg-[#080b0f] px-2 text-sm text-white">
          {session.workout.exercises.map((e,i)=><option key={e.id} value={i}>{i+1}. {e.name}{screenshotWorkout(session.workout.id)&&!exerciseScene(e,"no-cast")?" · video pending":""}</option>)}
        </select>
      </label>
      <label className="min-w-0 text-xs font-semibold text-white/60">Mode
        <select aria-label="Workout mode" value={projectionFocus ? (glassesMode ? "glasses" : "hologram") : "coach"} onChange={e=>changeProjectionFocus(e.target.value !== "coach", e.target.value === "glasses")} className="mt-1 min-h-11 w-full rounded-xl border border-white/15 bg-[#080b0f] px-2 text-sm text-white">
          <option value="coach">Coach</option><option value="hologram">Hologram</option><option value="glasses">Glasses · RayNeo</option>
        </select>
      </label>
      {workoutFootageLane(session.workout.id) && <p data-testid="footage-lane-warning" className="col-span-2 rounded-lg border border-cyan-300/25 bg-cyan-300/10 px-3 py-2 text-xs text-white/90">
        {workoutFootageLane(session.workout.id)==="cast"
          ? "CAST ONLY · Seated moving footage with supported LEFT WHITE CAST. No standing footage."
          : "NO CAST ONLY · Original no-cast coach footage. Not for non-weight-bearing recovery."}
        {" "}Source voices muted. Approved English Marcus only.
      </p>}
      {workoutFootageLane(session.workout.id)==="no-cast" && <label className="col-span-2 text-xs font-semibold text-white/75">Leg resistance plan (current session only)
        <select data-testid="leg-resistance-plan" aria-label="Leg resistance plan" disabled={session.running} value={legTrainingMode} onChange={e=>changeLegTrainingMode(e.target.value as LegTrainingMode)} className="mt-1 min-h-11 w-full rounded-xl border border-white/15 bg-[#080b0f] px-2 text-sm text-white"><option value="light">Light resistance · current restrictions</option><option value="clinician-cleared">Gradual return · clinician cleared</option></select>
        <span className="mt-1 block text-white/60">Light mode is the default for every new or resumed workout. Never raise leg resistance before clearance.</span>
      </label>}
      <details className="col-span-2 rounded-xl border border-white/15 p-3" data-testid="gym-equipment-profile">
        <summary className="cursor-pointer text-xs font-bold text-cyan-100">My gym · equipment inventory</summary>
        <p className="my-2 text-xs text-white/65">Confirm what is available now. The entire workout library stays intact; missing or unconfirmed equipment is flagged, never substituted.</p>
        {[...GYM_EQUIPMENT.map(e=>({id:e.id as string,label:e.label as string})),...Object.keys(appState.flexGymEquipment??{}).filter(k=>k.startsWith("custom:")).map(k=>({id:k,label:k.slice(7)}))].map(item=><label key={item.id} className="my-2 flex items-center justify-between gap-2 text-xs"><span>{item.label}</span><select aria-label={item.label} value={equipmentStatus(appState.flexGymEquipment,item.id)} onChange={e=>updateGymItem(item.id,e.target.value as GymEquipmentStatus)} className="min-h-10 rounded border border-white/20 bg-[#080b0f] px-2 text-white"><option value="unconfirmed">Confirm</option><option value="available">Available</option><option value="unavailable">Unavailable</option></select></label>)}
        <div className="mt-3 flex gap-2"><input aria-label="Add gym equipment" value={newGymItem} maxLength={70} onChange={e=>setNewGymItem(e.target.value)} placeholder="New equipment" className="min-w-0 flex-1 rounded border border-white/20 bg-[#080b0f] px-2 text-sm"/><button type="button" disabled={!newGymItem.trim()} onClick={()=>{const name=newGymItem.trim();if(name){updateGymItem("custom:"+name,"unconfirmed");setNewGymItem("");}}} className="rounded border border-cyan-300/40 px-3 py-2 text-xs">Add</button></div>
        {equipmentNeeds(exercise,appState.flexGymEquipment).filter(e=>e.status!=="available").map((e,i)=><p key={i} className="mt-1 text-xs text-amber-100">{e.label}: {e.status==="unavailable"?"unavailable":"not confirmed"} · check before exercise.</p>)}
      </details>
      {session.workout.requiresClearance && <details className="col-span-2 rounded-xl bg-black/30 p-3" open={!cleared}>
        <summary className="cursor-pointer text-xs font-bold text-cyan-100">{workoutFootageLane(session.workout.id)==="no-cast"?"Non-cast workout clearance":"Seated setup"} {cleared?"confirmed":"· confirm before starting"}</summary>
        {(workoutFootageLane(session.workout.id)==="no-cast"
          ? ["My clinician permits the movements and weight-bearing required by this workout; I will stay within my current restrictions.","These no-cast videos match my current abilities and my knee and shoulder restrictions.",legTrainingMode==="light"?"I will use only permitted light resistance for direct leg work, avoid heavy loading, and stop for pain or swelling.":"My clinician has cleared gradual leg-resistance progression; I will begin conservatively, stay within prescribed limits, and stop for symptoms."]
          : ["My clinician has cleared these seated movements and resistance.","I will keep my left leg supported and follow my actual weight-bearing restrictions.","My clinician cleared this duration and effort; I will stop for new pain, swelling or cast pressure."]).map((text,i)=><label key={text} className="mt-3 flex items-start gap-2 text-xs leading-relaxed"><input type="checkbox" aria-label={text} checked={clearance[i]} onChange={e=>setClearance(old=>old.map((v,j)=>j===i?e.target.checked:v))} className="mt-0.5 size-5 shrink-0"/>{text}</label>)}
      </details>}
    </section>
  );

  return (
    <main className={projectionFocus ? "h-dvh min-h-0 overflow-hidden bg-black text-white" : "min-h-dvh bg-[#080b0f] text-white"} data-projection-focus={projectionFocus ? "true" : "false"} data-testid="flex-training" data-display-mode={glassesMode ? "glasses" : projectionFocus ? "hologram" : "coach"} data-glasses-mode={glassesMode ? "true" : "false"}>
      <div className={projectionFocus ? "relative mx-auto h-full w-full max-w-none overflow-hidden" : "mx-auto max-w-7xl px-3 py-3 sm:px-5"}>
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
        {projectionFocus && (
          <nav aria-label="Projection workout controls" className="absolute right-3 top-3 z-[35] flex max-w-[76%] flex-wrap justify-end gap-2">
            {glassesMode && (
              <button type="button"
                onClick={() => {
                  if (document.fullscreenElement) {
                    void document.exitFullscreen().catch(() => setVoiceError("Could not exit fullscreen."));
                  } else {
                    void document.documentElement.requestFullscreen().catch(() => setVoiceError("If fullscreen is blocked, use Chrome's fullscreen or DeX display controls."));
                  }
                }}
                className="min-h-11 rounded-xl border border-white/25 bg-black/80 px-3 text-xs font-black text-white"
                data-testid="rayneo-fullscreen-toggle"
                aria-label="Toggle glasses fullscreen">Full screen</button>
            )}
            <button type="button" onClick={() => setProjectionSettingsOpen(true)}
              className="min-h-11 rounded-xl border border-white/25 bg-black/80 px-3 text-xs font-black text-white"
              data-testid="projection-controls-toggle">Controls</button>
            <button type="button" onClick={() => changeProjectionFocus(false)}
              className="min-h-11 rounded-xl border border-white/25 bg-black/80 px-3 text-xs font-black text-white"
              data-testid="projection-exit-toggle">Exit</button>
          </nav>
        )}
        {!projectionFocus && (
          <>
            <header className="flex items-center justify-between gap-3 px-1 py-1" data-testid="m3-clean-coach-header">
              <div className="min-w-0">
                <p className="text-xs font-extrabold uppercase tracking-[.15em] text-cyan-300">M3 FLEX COACH</p>
                <h1 className="mt-0.5 truncate text-xl font-extrabold leading-tight sm:text-2xl">Train with Marcus</h1>
              </div>
              <div className="flex shrink-0 gap-2">
                <a href="/" data-testid="v2-exit-to-workouts"
                  onClick={() => { if (session.running) dispatch({ type: "pause" }); }}
                  className="flex min-h-11 items-center rounded-xl border border-white/15 bg-white/5 px-3 text-sm font-semibold text-white/85"
                  aria-label="Back to M3 FLEX workouts">Workouts</a>
                <button type="button" aria-expanded={toolsOpen} aria-label="More coach tools"
                  onClick={() => setToolsOpen(!toolsOpen)}
                  className="min-h-11 rounded-xl border border-white/15 bg-white/5 px-3 text-sm font-semibold text-white">
                  {toolsOpen ? "Close" : "More"}
                </button>
              </div>
            </header>
            <div data-testid="flex-session-toolbar"
              className="mt-2 flex min-h-14 items-center justify-between gap-3 rounded-2xl border border-white/10 bg-[#111920] px-3 py-2">
              <div className="min-w-0">
                <p className="truncate text-sm font-bold text-white">{session.workout.title}</p>
                <p className="mt-0.5 text-xs text-white/65">
                  Exercise {currentExerciseNumber} of {Math.max(1, totalExercises)} ·{" "}
                  <span data-flex-presence={flexPresence} role="status" aria-live="polite" className="text-cyan-200">
                    {FLEX_PRESENCE_LABEL[flexPresence]}
                  </span>
                </p>
              </div>
              <button type="button" data-testid="workout-setup-toggle" aria-expanded={setupOpen}
                aria-controls="m3-workout-setup"
                onClick={() => setSetupOpen(value => !value)}
                className="min-h-11 shrink-0 rounded-xl border border-cyan-300/30 bg-cyan-300/10 px-3 text-sm font-bold text-cyan-100">
                {setupOpen ? "Close" : !cleared ? "Safety setup" : "Change"}
              </button>
            </div>
          </>
        )}
        {athleteError && (!projectionFocus || projectionSettingsOpen) && (
          <p role="alert" className="mt-2 rounded-xl border border-amber-300/30 bg-amber-300/10 px-3 py-2 text-xs text-amber-100">
            {athleteError}
          </p>
        )}

        <div className={projectionFocus ? "relative h-full w-full" : `mt-3 grid gap-3 ${toolsOpen ? "lg:grid-cols-[minmax(0,1fr)_320px]" : ""}`}>
          <section className={projectionFocus
            ? "relative h-dvh min-h-0 overflow-hidden bg-black"
            : "relative h-[calc(100dvh-176px)] min-h-[380px] max-h-[880px] sm:h-[calc(100dvh-190px)] sm:min-h-[460px] self-start overflow-hidden rounded-3xl border border-white/10 bg-[#070c12]"} data-testid="v2-trainer-stage" data-scene-role={resolvedScene.role} data-scene-id={stageMedia?.sceneId ?? (noCastIdlePhase ? "no-cast-idle" : "missing")} data-video-ready={motionReadyForTick ? "true" : "false"}>
            <LiveFlexProvider
              presence={flexPresence}
              visible={showCoach && session.phase !== "complete" && showTalkingFace}
            />
            {realTimeRigReady && <M3GymRenderer session={session} />}
            {showCoach && !realTimeRigReady && stageMedia && (
              <CoachMotion
                key={stageMedia.url}
                url={stageMedia.url}
                playing={showCoach && videoPlaying}
                muted={true}
                onPlaybackFailure={mediaFailed}
                onVideoReady={() => setMotionReadyKey(expectedMotionKey)}
                onPlaybackStateChange={(isPlaying) => {
                  setActiveMotionKey(isPlaying ? expectedMotionKey : "");
                }}
                onRetry={() => {
                  setVisualStopped(false);
                  setVoiceError(null);
                  if (cleared) dispatch({type:"start"});
                }}
                rate={videoRate}
                stableFraming={stableCoachFraming}
                cycleKey={expectedMotionKey}
                preloadUrl={stagePreloadUrl}
                className={projectionFocus
                  ? "absolute inset-0 h-full w-full"
                  : "absolute inset-x-0 top-[69px] bottom-[158px] w-full sm:top-[75px] sm:bottom-[156px] lg:top-[70px] lg:bottom-[154px]"}
                label={`Marcus · ${resolvedScene.role} · ${stageMedia.label}`}
              />
            )}
            {showCoach && !realTimeRigReady && noCastIdlePhase && !stageMedia && (
              <div className="absolute inset-0 overflow-hidden bg-[#070c12]" data-testid="noncast-rest-stage" aria-label="Original Marcus full-body rest view">
                <img
                  src={COACH_REFERENCE}
                  alt="Approved original full-body Marcus image; movement paused during rest"
                  className="absolute inset-0 h-full w-full object-contain opacity-80"
                />
                <div className="absolute inset-0 bg-gradient-to-t from-black/85 via-transparent to-black/45" />
                <div role="status" className="absolute inset-x-4 bottom-[172px] rounded-2xl border border-cyan-300/30 bg-black/75 p-3 text-center text-white">
                  <p className="text-lg font-bold">{session.phase === "complete" ? "Workout complete" : "Rest · Marcus is idle"}</p>
                  <p className="mt-1 text-sm text-white/85">
                    {session.phase === "complete"
                      ? "Your session is complete."
                      : `Next movement begins after your rest. ${session.phaseSecondsLeft ?? 0} seconds remaining.`}
                  </p>
                </div>
              </div>
            )}
            {showCoach && !realTimeRigReady && !stageMedia && !noCastIdlePhase && (
              <div
                className="absolute inset-0 bg-[#070c12]"
                data-testid="motion-pending-stage"
                aria-label={`Approved motion pending for ${exercise?.name ?? "movement"}`}
              >
                <div role="status" className="absolute inset-x-3 top-[70px] bottom-[166px] overflow-y-auto rounded-2xl border border-amber-300/40 bg-black/95 p-4 text-center">
                  <p className="text-lg font-bold">Marcus needs this movement</p>
                  <p className="mt-2 text-sm text-white/80">
                    The exact moving demonstration for {exercise?.name ?? "this exercise"} is not approved yet.
                    This movement cannot start or count while the demo is missing.
                  </p>
                  {session.workout.exercises.some((candidate, index) =>
                    index !== session.exerciseIndex && Boolean(exerciseScene(candidate,lane))) && (
                    <label className="mt-4 block text-left text-xs font-bold text-cyan-100">
                      Choose an exercise with an approved moving demonstration
                      <select
                        aria-label="Play approved exercise"
                        defaultValue=""
                        onChange={(event) => {
                          const index = Number(event.currentTarget.value);
                          if (Number.isInteger(index) && exerciseScene(session.workout.exercises[index],lane)) {
                            stopRecordedCoachAudio("trainer-scene");
                            dispatch({ type: "select-exercise", exerciseIndex: index });
                          }
                        }}
                        className="mt-2 min-h-12 w-full rounded-xl border border-cyan-300/40 bg-[#111820] px-3 text-sm text-white"
                      >
                        <option value="" disabled>Choose a moving exercise</option>
                        {session.workout.exercises.map((candidate, index) =>
                          index !== session.exerciseIndex && exerciseScene(candidate,lane) ?
                            <option key={candidate.id} value={index}>{candidate.name}</option> : null)}
                      </select>
                    </label>
                  )}
                  {session.workout.id !== "recovery" && (
                    <button type="button" onClick={() => chooseWorkout("recovery")}
                      className="mt-3 min-h-12 w-full rounded-xl bg-cyan-300 px-3 text-sm font-extrabold text-black">
                      Open approved seated workout
                    </button>
                  )}
                  <p className="mt-3 text-xs text-white/55">
                    Your original workout prescription is preserved. No replacement actor or unrelated exercise is shown.
                  </p>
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
            <div className="pointer-events-none absolute inset-0 z-[3] bg-gradient-to-b from-black/45 via-transparent to-black/65" />

            {projectionFocus && (
              <div className="pointer-events-none absolute left-3 top-3 z-[7] max-w-[44%] text-[10px] font-semibold text-cyan-200/70"
                data-testid="projection-format-disclosure">
                {realTimeRigReady ? "Approved 3D renderer" : glassesMode ? "RayNeo GT Max · 2D display · 3D avatar pending" : "2D projection · 3D avatar pending"}
              </div>
            )}
            <div className={projectionFocus
              ? "pointer-events-none absolute inset-x-0 top-12 z-[4] px-3"
              : "pointer-events-none absolute inset-x-0 top-0 z-[4] p-3"}>
              <div className={projectionFocus
                ? "max-w-[min(58%,320px)] rounded-xl bg-black/25 p-2"
                : "max-w-[min(78%,420px)] rounded-xl bg-black/45 p-3 backdrop-blur-sm"}>
                <p className="text-xs font-extrabold uppercase tracking-[.10em] text-cyan-300">
                  {glassesMode ? "Glasses" : viewpoint.label} · {session.phase}
                </p>
                <h2 className={projectionFocus ? "mt-1 text-base font-extrabold leading-tight" : "mt-1 text-xl font-extrabold leading-tight sm:text-2xl"}>
                  {stageTitle}
                </h2>
                <p className="mt-1 text-xs font-semibold text-white/70">
                  {session.phase === "complete" ? "Workout complete · breathe and recover"
                    : session.phase === "rest" || session.phase === "transition"
                      ? `${session.phaseSecondsLeft ?? 0}s rest · Next: ${exercise?.name ?? "next movement"}`
                      : `${exercise?.seconds ? `${exercise.seconds}s work` : exercise?.reps ?? ""} · Set ${Math.min(session.setIndex+1,exercise?.sets??1)}/${exercise?.sets??1}`}
                </p>
              </div>
            </div>

            <div hidden={projectionFocus || !toolsOpen}><V2LiveHeartRate /></div>
            <V2TrainingCamera
              session={session}
              onCue={giveFeedback}
              onRepCapture={captureReps}
              stance={boxingStance}
              onBoxingSnapshot={receiveBoxing}
              onRoundSummary={reportRound}
            />

            {projectionFocus && (flexThinking || lastCoachAnswer) && (
              <p className="pointer-events-none absolute bottom-[96px] left-3 right-3 z-[12] max-w-[90%] rounded-xl bg-black/70 px-3 py-2 text-xs text-cyan-50"
                data-testid="projection-coach-answer" aria-live="polite">
                {flexThinking ? "Marcus is preparing an answer…" : lastCoachAnswer?.slice(0, 200)}
              </p>
            )}
            <div className={projectionFocus
              ? "absolute inset-x-0 bottom-0 z-[9] p-2"
              : "absolute inset-x-0 bottom-0 z-[9] p-2 sm:p-3"}>
              <div data-testid="m3-primary-workout-controls"
                className="rounded-2xl border border-white/15 bg-[#080e14]/95 px-3 py-3 shadow-2xl backdrop-blur-xl">
                <div className="flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <p className="truncate text-sm font-extrabold text-white">{stageTitle}</p>
                    <p className="mt-0.5 text-xs font-medium text-white/70">
                      {session.phase === "complete" ? "Workout complete" :
                        session.phase === "rest" || session.phase === "transition" ? "Recovery · breathe" :
                        `Set ${Math.min(session.setIndex + 1, exercise?.sets ?? 1)} of ${exercise?.sets ?? 1} · ${exercise?.reps ?? "Follow along"}`}
                    </p>
                  </div>
                  <div className="shrink-0 text-right">
                    <p className="font-mono text-2xl font-bold tabular-nums text-white"
                      aria-label="Workout time">{mmss(session.phaseSecondsLeft ?? session.elapsedSeconds)}</p>
                    <p className="text-[11px] text-white/60">{session.phaseSecondsLeft === null ? "elapsed" : "remaining"}</p>
                  </div>
                </div>
                <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-white/15"
                  role="progressbar" aria-label="Workout exercise progress" aria-valuemin={0}
                  aria-valuemax={100} aria-valuenow={exerciseProgress}>
                  <div className="h-full rounded-full bg-cyan-300 transition-[width]"
                    style={{ width: `${exerciseProgress}%` }} />
                </div>
                {exercise?.limitedLegLoading && <p role="status" className="mt-2 text-xs font-bold text-amber-100" data-testid="light-leg-warning">Light leg work only · no automatic load increases · use only permitted resistance.</p>}
                {projectionFocus && !cleared && <button type="button" onClick={()=>setProjectionSettingsOpen(true)} className="mt-2 min-h-10 w-full rounded-lg border border-amber-300/40 text-xs font-bold text-amber-100">Review workout clearance to enable Start</button>}
                {projectionFocus && voiceError && <p role="alert" className="mt-2 text-xs text-amber-200">{voiceError}</p>}
                <div className="mt-3 grid grid-cols-3 gap-2">
                  <button type="button" onClick={toggleWorkout}
                    disabled={session.phase === "complete" || !cleared || ((session.phase === "ready" || session.phase === "work") && !stageMedia && !realTimeRigReady)}
                    className="flex min-h-12 flex-col items-center justify-center gap-1 rounded-xl border border-white/20 bg-white/10 px-1 py-2 text-sm font-bold text-white disabled:opacity-40"
                    aria-label={session.running ? "Pause workout" : "Start workout"}>
                    {session.running ? <Pause className="size-5" /> : <Play className="size-5" />}
                    <span>{session.running ? "Pause" : session.elapsedSeconds > 0 ? "Resume" : "Start"}</span>
                  </button>
                  <button type="button"
                    onClick={() => dispatch({ type: "complete-set", expectedExerciseIndex: session.exerciseIndex, expectedSetIndex: session.setIndex })}
                    disabled={session.phase !== "work" || !session.running || !cleared}
                    className="flex min-h-12 flex-col items-center justify-center gap-1 rounded-xl bg-cyan-300 px-1 py-2 text-sm font-extrabold text-black disabled:opacity-40"
                    aria-label="Complete set and advance">
                    <Check className="size-5" /><span>Done Set</span>
                  </button>
                  <button type="button"
                    data-testid={projectionFocus ? "projection-voice-toggle" : "m3-ask-marcus"}
                    aria-label="Ask Marcus" aria-pressed={voiceControl.listening}
                    onClick={() => {
                      if (voiceControlAvailable()) {
                        if (voiceControl.listening) stopListening();
                        else startListening();
                      } else {
                        setVoiceError("Voice listening is unavailable in this browser. Use the coach question field in More.");
                        if (projectionFocus) setProjectionSettingsOpen(true);
                        else setToolsOpen(true);
                      }
                    }}
                    className={`flex min-h-12 flex-col items-center justify-center gap-1 rounded-xl border px-1 py-2 text-sm font-bold ${voiceControl.listening
                      ? "border-cyan-300 bg-cyan-300/20 text-cyan-100"
                      : "border-white/20 bg-white/10 text-white"}`}>
                    {voiceControl.listening ? <Mic className="size-5" /> : <MicOff className="size-5" />}
                    <span>{voiceControl.listening ? "Listening" : "Ask Marcus"}</span>
                  </button>
                </div>
                {!projectionFocus && nextExerciseName && session.phase !== "complete" && (
                  <p className="mt-2 truncate text-xs text-white/55" data-testid="m3-up-next">
                    Up next · {nextExerciseName}
                  </p>
                )}
              </div>
            </div>
          </section>

          {((!projectionFocus && toolsOpen) || projectionSettingsOpen) && (
          <aside className={projectionFocus
            ? "absolute inset-0 z-[50] space-y-3 overflow-y-auto bg-[#080b0f] p-3 pb-20"
            : "space-y-3"} aria-label="Optional workout settings">
            {projectionFocus && (
              <div className="sticky top-0 z-10 flex items-center justify-between gap-2 rounded-xl border border-cyan-300/25 bg-[#111820] p-3">
                <span className="text-sm font-black text-cyan-200">Workout controls</span>
                <button type="button" onClick={() => setProjectionSettingsOpen(false)}
                  data-testid="projection-close-settings"
                  className="min-h-11 rounded-lg bg-cyan-300 px-4 text-sm font-black text-black">
                  Return to Marcus
                </button>
              </div>
            )}
            {projectionFocus && selectorPanel}
            {glassesMode && <section className="rounded-2xl border border-cyan-300/25 bg-black/40 p-3">
              <button type="button" data-testid="marcus-glasses-audio-test" disabled={session.running} onClick={()=>void testCoachAudio()} className="min-h-12 w-full rounded-xl border border-cyan-300/40 px-3 text-sm font-bold text-cyan-100 disabled:opacity-40">Test Marcus audio</button>
              <p role="status" className="mt-2 text-xs text-white/80">{audioTest==="playing"?"Marcus recording started. Confirm you hear it through the glasses.":audioTest==="failed"?"Audio could not start. Try again with the glasses connected.":"Test while paused or before starting. No workout progress is recorded."}</p>
            </section>}
            {!projectionFocus && (
              <section data-testid="m3-secondary-workout-actions"
                className="rounded-2xl border border-white/10 bg-white/[.035] p-3">
                <h2 className="text-base font-bold text-white">Additional controls</h2>
                <p className="mt-1 text-xs text-white/60">Optional settings stay out of Marcus's demonstration.</p>
                <div className="mt-3 grid grid-cols-2 gap-2">
                  <button type="button" aria-label={voiceOn ? "Mute Marcus" : "Enable Marcus voice"}
                    onClick={() => void toggleVoice()}
                    className="flex min-h-11 items-center justify-center gap-2 rounded-xl bg-white/10 px-2 text-sm font-semibold">
                    {voiceOn ? <Volume2 className="size-4" /> : <VolumeX className="size-4" />}
                    {voiceOn ? "Voice on" : "Voice off"}
                  </button>
                  <button type="button" aria-label="Reset workout" onClick={() => {
                    if (window.confirm("Reset this workout session? Your current session progress will be cleared.")) {
                      dispatch({ type: "reset", workout });
                    }
                  }} className="flex min-h-11 items-center justify-center gap-2 rounded-xl bg-white/10 px-2 text-sm font-semibold">
                    <RotateCcw className="size-4" />Reset
                  </button>
                  <button type="button" aria-label="Stop workout"
                    onClick={() => {
                      setVisualStopped(true);
                      dispatch({ type: "pause" });
                      stopMarcusCue(); stopFridayPremiumCue(); stopDetailedExerciseSpeech();
                      stopRecordedCoachAudio("trainer-scene"); stopListening(); stopCamera();
                      setClearance([false,false,false]); setSetupOpen(true);
                      setLiveCue("Workout stopped. Your progress is saved.");
                    }} className="col-span-2 min-h-11 rounded-xl border border-red-300/20 bg-red-500/10 px-3 text-sm font-semibold text-red-200">
                    Stop workout
                  </button>
                </div>
              </section>
            )}
            {glassesMode && (
              <details data-testid="rayneo-connection-guide" className="rounded-2xl border border-cyan-300/25 bg-cyan-300/5 p-3">
                <summary className="cursor-pointer text-sm font-bold text-cyan-100">RayNeo GT Max setup</summary>
                <p className="mt-2 text-xs leading-relaxed text-white/75">Connect the included USB-C video cable to your Samsung Fold. Use screen mirroring, or start Samsung DeX and open this same workout in Chrome on the glasses display.</p>
                <p className="mt-2 text-xs leading-relaxed text-white/75">The glasses display Marcus and can play audio through their speakers. Voice commands still depend on the connected phone/browser microphone and its permissions. Direct glasses microphone or spatial input is not verified.</p>
                <p className="mt-2 text-xs leading-relaxed text-amber-100">Use seated workouts while your injured left leg stays supported. This is a wearable 2D screen, not a physical hologram.</p>
              </details>
            )}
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
    stopRecordedCoachAudio("trainer-scene");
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
                Marcus’s approved recordings coach your workout. Live answers use his approved voice when connected; otherwise the answer appears here.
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
                    <button type="button" onClick={() => void speakThroughLiveFlex(lastCoachAnswer)}
                      aria-label="Replay Flex answer"
                      className="mt-3 min-h-10 rounded-lg border border-cyan-300/25 px-3 text-xs font-bold text-cyan-100">
                      Replay answer aloud
                    </button>
                  )}
                </div>
              )}
              {replySpeaking && <p className="mt-2 text-xs font-bold text-cyan-200">Marcus is answering aloud</p>}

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
                    Start or Resume enables hands-free listening with microphone permission. Ask “Marcus, how do I do this?” Android recognition restarts after silence while the page is open; background listening depends on phone restrictions.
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
                  placeholder="Ask Marcus about this workout…"
                  aria-label="Ask Marcus"
                  className="min-h-11 min-w-0 flex-1 rounded-xl border border-white/10 bg-black/35 px-3 text-xs text-white outline-none placeholder:text-white/35 focus:border-cyan-300/50"
                />
                <button
                  type="submit"
                  disabled={!flexQuestion.trim() || flexThinking}
                  className="min-h-11 rounded-xl bg-cyan-300 px-3 text-xs font-black uppercase text-black disabled:opacity-40"
                >
                  {flexThinking ? "Thinking…" : "Ask Marcus"}
                </button>
              </form>
              <p className="mt-1 text-[10px] leading-relaxed text-white/35">
                Typed questions use the same Flex workout context and conversation memory as hands-free voice.
              </p>
            </section>

            <section className="rounded-3xl border border-white/10 bg-white/[.035] p-4">
              <p className="mt-2 text-xs text-white/50">{workout.focus}</p>
              {session.workout.exercises.some((item) => !exerciseScene(item,lane)) && (
                <p role="status" className="mt-2 text-xs text-amber-200">
                  Moving demos still missing: {session.workout.exercises
                    .filter((item) => !exerciseScene(item,lane))
                    .map((item) => item.name).join(", ")}. These exercises remain in your workout.
                </p>
              )}
              <div className="mt-3 space-y-1">
                {session.workout.exercises.map((item, index) => {
                  const approved = Boolean(exerciseScene(item,lane));
                  const recovered = false;
                  const selected = index === session.exerciseIndex;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => dispatch({ type: "select-exercise", exerciseIndex: index })}
                      className={`flex min-h-11 w-full items-center justify-between gap-2 rounded-xl px-3 text-left text-xs ${
                        selected ? "bg-cyan-300/15 text-cyan-100" : "bg-black/25 text-white/65"
                      }`}
                    >
                      <span>{index + 1}. {item.name}</span>
                      {approved ? (
                        <Check className="size-4 shrink-0 text-emerald-300" />
                      ) : recovered ? (
                        <span className="shrink-0 rounded-full bg-amber-300/10 px-2 py-1 text-[9px] font-black text-amber-200">Motion demo</span>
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
                {exercise?.category === "strength" && (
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
          </aside>)}
        </div>
        {!projectionFocus && (
          <div className="mt-3 pb-4" id="m3-workout-setup">
            {setupOpen && (
              <section aria-label="Change workout and safety setup" data-testid="m3-setup-expanded">
                {selectorPanel}
              </section>
            )}
            {!cleared && !setupOpen && (
              <button type="button" onClick={() => setSetupOpen(true)}
                className="w-full rounded-xl border border-amber-300/30 bg-amber-300/10 px-4 py-3 text-left text-sm font-semibold text-amber-100">
                Confirm seated safety setup before starting
              </button>
            )}
            {liveCue && <details className="mt-2 rounded-xl bg-white/5 px-3 py-2">
              <summary className="cursor-pointer text-sm font-medium text-cyan-100">Marcus's current guidance</summary>
              <p role="status" data-testid="marcus-current-cue" className="mt-2 text-sm text-cyan-50">{liveCue}</p>
            </details>}
            {voiceError && <p role="alert" className="mt-2 text-sm text-amber-200">{voiceError}</p>}
            {voiceControl.error && <p role="alert" className="mt-2 text-sm text-amber-200">{voiceControl.error}</p>}
          </div>
        )}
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
