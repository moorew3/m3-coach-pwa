import { seekableExerciseVideoUrl } from "@/lib/exercise-video-url";
import { createFileRoute } from "@tanstack/react-router";
import { useCallback, useEffect, useMemo, useReducer, useRef, useState, useSyncExternalStore } from "react";
import {
  Check, Eye, Glasses, Hand, Maximize, Minimize, Pause, Play,
  RotateCcw, UserRound, Volume2, VolumeX,
} from "lucide-react";
import { FlexMusic } from "@/components/FlexMusic";
import { mirrorLight, mirrorMotivation, type MirrorDisplay } from "@/v2/mirror-presentation";
import { CoachMotion } from "@/components/CoachMotion";
import { ActivePhaseClock } from "@/v2/active-phase-clock";
import { exerciseDemoRole, exerciseDemoLabel, coachPresenceDuringDemo } from "@/v2/exercise-demo-role";
import { decideSarahCommand, installSarahWorkoutBridge, sarahPublicStatus, type SarahControlState, type SarahPlayer } from "@/v2/sarah-workout-bridge";
import { PhysiqueGoal, readSavedPhysiqueGoal, PHYSIQUE_GOAL_KEY, PHYSIQUE_GOAL_CHANGED } from "@/components/PhysiqueGoal";
import { buildPermittedSession, restoreGoalSession, buildWeakPointReview, WEAK_POINT_AREAS, weakPointReviewRequest } from "@/v2/adaptive-goal-session";
import { COMBAT_LESSON_GROUPS, COMBAT_STUDY_PREFIX, combatStudyExercise, buildCombatStudy, restoreCombatStudy, combatStudyRequest } from "@/v2/combat-study";
import type { GoalArea } from "@/v2/physique-recommendations";
import { coachMotionFor, COACH_REFERENCE } from "@/data/coach-identity";
import type { BoxingStance } from "@/v2/boxing-form";
import { localCoachReply, readLocalNutrition, type LocalCoachContext } from "@/v2/local-coach";
import { createLocalCoachClient, FLEX_LOCAL_ORIGIN, localHealthMessage } from "@/v2/local-model-client";
import { createCoachQuestionResolver } from "@/v2/local-coach-conversation";
import { FLEX_NAME, FLEX_VOICE_NAME } from "@/lib/coach-persona";
import { useCoachSpeaking } from "@/lib/coach-voice";
import { cameraFrameSnapshot, startCamera, stopCamera } from "@/lib/vision/camera";
import { currentCameraEvidence, type CameraEvidence } from "@/v2/camera-evidence";
import {
  repsIn, setCommandHandler, setConversationHandler, startListening,
  stopListening, submitCoachConversation, useVoiceControl, voiceControlAvailable, weightIn,
} from "@/lib/voice-commands";
import { V2_VIEWPOINTS, V2_WORKOUTS } from "@/v2/catalog";
import { LOW_IMPACT_STRENGTH, LOW_IMPACT_CARDIO, LOW_IMPACT_CARDIO_DRAFT, isPrivateCardioPreview } from "@/v2/low-impact-program";
import { ORIGINAL_WEEK_WORKOUTS, originalWorkoutForToday } from "@/v2/original-week-workouts";
import { compactSessions, rotatingSession, trainingWeek } from "@/v2/compact-sessions";
import { BALANCED_WEEK, BALANCED_WEEK_WORKOUTS, balancedDay, LOW_IMPACT_RULE } from "@/v2/balanced-week";
import { approvedCoachMedia, nextApprovedCoachMedia } from "@/v2/approved-coach-media";
import { recoveredMotionFor } from "@/v2/recovered-motion-media";
import { movementCycleHold, originalMovementCycleHold, balancedMovementReplacement, balancedMovementRate } from "@/data/movement-cycle-review";
import { sessionDemoPreview } from "@/v2/session-demo-preview";
import { MARCUS_MOTIVATION, MOTIVATION_URL, motivationAt, completedMotivation } from "@/v2/marcus-motivation";
import { playMarcusCue, preloadMarcusAudio, stopMarcusCue } from "@/v2/marcus-cue-audio";
import {
  unlockRecordedCoachAudio,
  playRecordedCoachAudio, playNativeRecordedCoachAudio, preloadRecordedCoachAudio, stopRecordedCoachAudio,
  recordedCoachAudioBusy,
  recordedCoachSpeaking,
  subscribeRecordedCoachSpeech,
} from "@/v2/recorded-coach-player";
import { speakDetailedExercise, speakDetailedExerciseWhenReady, stopDetailedExerciseSpeech } from "@/v2/detailed-exercise-speech";
import { playFridayPremiumCue, preloadFridayPremiumCue, stopFridayPremiumCue, hasFridayPremiumCue } from "@/v2/friday-premium-voice";
import { hasMarcusTrainer, preloadMarcusTrainer, playMarcusTrainer, stopMarcusTrainer, replayMarcusRecording, stopMarcusPreview, type TrainerPart } from "@/v2/marcus-trainer-audio";
import { marcusQuestionPart } from "@/v2/marcus-question-intent";
import { stopCoachReply } from "@/v2/coach-reply-speech";
import { V2TrainingCamera } from "@/v2/training-camera";
import { M3GymRenderer } from "@/v2/renderer";
import { hasApprovedRealTimeCoach } from "@/v2/rig-release";
import { FLEX_PRESENCE_LABEL, resolveFlexPresence } from "@/v2/flex-presence";
import { PremiumNav } from "@/components/PremiumNav";
import { FLEX_HISTORY_KEY, historySnapshot, readWorkoutLogs, saveWorkoutLog, type WorkoutLog } from "@/v2/workout-log";
import { previousStrengthSessions, reviewRecordedLoad } from "@/v2/strength-history";
import { circuitCueAt } from "@/v2/circuit-coaching";
import { movementPermission, safetyConcern, SAFETY_HOLD_KEY } from "@/v2/premium-safety";
import {
  interruptLiveFlex,
  liveFlexSpeaking,
  subscribeLiveFlexSpeaking,
} from "@/v2/live-flex-bridge";
import { readAthletePortrait, saveAthletePortrait } from "@/v2/athlete-portrait";
import { WorkoutOpeningScene } from "@/v2/workout-opening-scene";
import { warmupPlanFor } from "@/v2/progression";
import { createV2Session, sessionExercise, v2SessionReducer } from "@/v2/session";
import type { V2Mode, V2Session } from "@/v2/types";

export const Route = createFileRoute("/v2")({
  // This browser-dependent coach must mount on the client.
  ssr: false,
  head: () => ({
    meta: [
      { title: "FLEX COACH MIRROR — M3 Flex" },
      {
        name: "description",
        content: "Approved real-coach motion, a shared workout, and opt-in on-device movement tracking.",
      },
    ],
  }),
  component: V2Coach,
});

const V2_LOCAL_SAVE = "m3-coach-v2-local-session-v1";
const V2_CARDIO_PREVIEW_SAVE = "m3-coach-v2-cardio-qa-session-v1";
const isCardioPreviewPage = () => isPrivateCardioPreview(window.location);
// Original prescriptions remain in the library. Only compact rotations enter a session.
// New programs are additive. Cardio remains gated until the complete moving
// demonstration, approved voice, warm-up/cool-down and transition QA pass.
const SOURCE_WORKOUTS = [
  ...ORIGINAL_WEEK_WORKOUTS,
  ...V2_WORKOUTS,
  ...LOW_IMPACT_STRENGTH,
  ...BALANCED_WEEK_WORKOUTS,
  ...(LOW_IMPACT_CARDIO_DRAFT.releaseReady ? [LOW_IMPACT_CARDIO] : []),
];
const ALL_V2_WORKOUTS = SOURCE_WORKOUTS.flatMap(compactSessions);
const WEAK_HISTORY_EXERCISES = SOURCE_WORKOUTS.flatMap(w=>w.exercises);
const hasWeakDemo=(item:V2Session["workout"]["exercises"][number])=>Boolean(approvedCoachMedia(item)||recoveredMotionFor(item));
const todaySession = () => rotatingSession(originalWorkoutForToday(), trainingWeek());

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
  const [workoutId, setWorkoutId] = useState(() => todaySession().id);
  const [session, dispatch] = useReducer(v2SessionReducer, todaySession(), createV2Session);
  const workout = session.workout;
  const runId = useRef<string>("");
  const [actualWeights,setActualWeights] = useState<Record<string, number>>({});
  const [historyError,setHistoryError] = useState("");
  const [historyLogs,setHistoryLogs] = useState<WorkoutLog[]>([]);
  const [historyReadable,setHistoryReadable] = useState(false);
  const [weakReviewOpen,setWeakReviewOpen]=useState(false);
  const [weakArea,setWeakArea]=useState<GoalArea | "">("");
  const [weakRecovered,setWeakRecovered]=useState(false);
  const [weakNotice,setWeakNotice]=useState("");
  const [combatStudyOpen,setCombatStudyOpen]=useState(false);
  const [combatSkill,setCombatSkill]=useState("boxing-stance");

  const lastLogFingerprint = useRef("");
  const resetSession = (next: V2Session["workout"]) => {
    cancelCoachQuestion();
    runId.current = crypto.randomUUID();
    lastLogFingerprint.current = "";
    setActualWeights({});
    setWorkoutId(next.id);
    dispatch({type:"reset",workout:next});
  };
  const circuit = Boolean(workout.circuit);
  const motionPhase = ["warmup", "work", "cooldown"].includes(session.phase);
  const motionCycle = `${workout.id}:${session.exerciseIndex}:${session.setIndex}:${session.phase}`;
  const [playingCycle, setPlayingCycle] = useState<string | null>(null);
  const [audioCycle, setAudioCycle] = useState<string | null>(null);
  const circuitClock = useRef(new ActivePhaseClock());
  const [hydrated, setHydrated] = useState(false);
  const [cardioPreview, setCardioPreview] = useState(false);
  const [bandReview, setBandReview] = useState(false);
  useEffect(() => {
    const preview = isCardioPreviewPage();
    setCardioPreview(preview);
    setBandReview(preview && new URLSearchParams(window.location.search).get("band-review") === "1");
  }, []);
  const newPreset = workout.id.startsWith("low-impact-") || workout.id.startsWith("balanced-week-");
  const [safetyHold, setSafetyHold] = useState(false);
  const safetyHoldRef = useRef(false);
  const [focusMode, setFocusMode] = useState(false);
  const stageRef = useRef<HTMLElement>(null);
  const [advanced, setAdvanced] = useState(false);
  const [watchDemoKey, setWatchDemoKey] = useState<string | null>(null);
  useEffect(() => { setWatchDemoKey(null); return stopMarcusPreview; }, [session.workout.id, session.exerciseIndex, session.setIndex, session.phase, session.running]);
  const [display, setDisplay] = useState<MirrorDisplay>("phone");
  const [edgeLight, setEdgeLight] = useState(true);
  const presetAllowed = () => {
    const profile = readSavedPhysiqueGoal();
    const personalized = session.workout.id.startsWith("goal-v1:");
    if (session.workout.id.startsWith(COMBAT_STUDY_PREFIX) && !session.workout.exercises.every(item=>Boolean(approvedCoachMedia(item)))) return false;
    if (session.workout.id.startsWith("goal-v1:weak:") && !session.workout.exercises.every(hasWeakDemo)) return false;
    if (session.workout.id.startsWith("goal-v1:weak:") && session.phase==="ready" && !session.completedSetIds.length && hydrated) {
      const area=session.workout.id.split(":")[2] as GoalArea;
      try {
        const current=buildWeakPointReview(profile,area,readWorkoutLogs(window.localStorage),mountainDayKey(),true,WEAK_HISTORY_EXERCISES,hasWeakDemo);
        if (!current.workout || current.workout.id!==session.workout.id) return false;
      } catch {return false;}
    }
    return movementPermission(profile.clearance, personalized,
      personalized && Boolean(restoreGoalSession(session.workout.id, profile)), safetyHoldRef.current);
  };
  const canReplaceUnstarted = hydrated && !session.running && session.phase === "ready" &&
    session.elapsedSeconds === 0 && session.completedSetIds.length === 0 &&
    !Object.keys(session.setResults).length && !Object.keys(session.targetWeights).length && !Object.keys(actualWeights).length;
  const weakCanReplace=canReplaceUnstarted || (hydrated && !session.running && session.phase==="complete");
  const weakReview=weakReviewOpen && hydrated
    ? buildWeakPointReview(readSavedPhysiqueGoal(),weakArea,historyReadable?historyLogs:null,mountainDayKey(),weakRecovered,WEAK_HISTORY_EXERCISES,hasWeakDemo)
    : undefined;
  const weakMessages={
    "no-area":"Choose a muscle group you want to work on.",
    "history-unavailable":"Recent records could not be checked reliably. Keep the rest day or review history first.",
    "recent-activity":"You have recorded sets involving this area today or yesterday. Keep this area for recovery rather than adding another session.",
    "recovery-unconfirmed":"Confirm you feel recovered and the activity is within your existing movement permissions.",
    "no-permitted-movement":"No matching individually permitted exercise is available. Your movement settings have not changed.",
    "no-reviewed-demo":"No reviewed moving demonstration matches an available exercise for this area.",
    "ready":"Review the selected exercises before loading. This is not a workout start."
  } as const;
  const loadWeakReview=()=>{
    setWeakNotice("");
    if (!weakCanReplace || safetyHoldRef.current || cardioPreview || !weakRecovered || !weakReview?.workout) {setWeakNotice("Keep your current session and review your recovery before loading.");return;}
    try {
      const fresh=buildWeakPointReview(readSavedPhysiqueGoal(),weakArea,readWorkoutLogs(window.localStorage),mountainDayKey(),weakRecovered,WEAK_HISTORY_EXERCISES,hasWeakDemo);
      if (!fresh.workout || fresh.workout.id!==weakReview?.workout?.id) {setWeakNotice(weakMessages[fresh.status]);return;}
      resetSession(fresh.workout);setWeakRecovered(false);setWeakReviewOpen(false);
      setLiveCue("Optional weak-point session loaded for review. Your workout has not started. Respect all existing movement limits.");
    } catch {setWeakNotice("Unable to read your saved training history. Rest instead; no workout was replaced.");}
  };
  const selectedCombatStudy=buildCombatStudy(combatSkill,item=>Boolean(approvedCoachMedia(item)));
  const canLoadCombatStudy=weakCanReplace && !cardioPreview && !safetyHold && !safetyHoldRef.current;
  const loadCombatStudy=()=>{
    if (!canLoadCombatStudy) return;
    const next=buildCombatStudy(combatSkill,item=>Boolean(approvedCoachMedia(item)));
    if (!next) return;
    resetSession(next);
    dispatch({type:"set-mode",mode:"shadow"});
    setCombatStudyOpen(false);
    setLiveCue("Skill loaded for review. Watch the demonstration first; do not practice unless the exact movement is permitted. Nothing has started or been logged.");
  };
  const permittedCandidate = canReplaceUnstarted && !safetyHold && !safetyHoldRef.current && !cardioPreview && !presetAllowed()
    ? buildPermittedSession(readSavedPhysiqueGoal()) : undefined;
  const loadPermittedForReview = () => {
    if (!canReplaceUnstarted || safetyHoldRef.current || cardioPreview) return;
    const next = buildPermittedSession(readSavedPhysiqueGoal());
    if (!next) { setLiveCue("No saved individually permitted movement. Review movement permissions."); return; }
    setWatchDemoKey(null);
    resetSession(next);
    setShowGoal(false);
    setAdvanced(false);
    setLiveCue("Permitted movements loaded for review. Confirm every setup, prescribed limit, and movement before Start. This has not started or logged a workout.");
  };
  const permissionMessage = () => safetyHoldRef.current
    ? "Workout held after a symptom report. Review the safety notice before starting again."
    : "Review movement permissions. Only a clinician-cleared session or an individually approved personalized session can start.";
  useEffect(() => {
    try {
      safetyHoldRef.current = window.localStorage.getItem(SAFETY_HOLD_KEY) === "1";
      setSafetyHold(safetyHoldRef.current);
    } catch { /* Device storage may be unavailable. */ }
  }, []);
  useEffect(() => {
    const sync = () => setFocusMode(document.fullscreenElement === stageRef.current);
    document.addEventListener("fullscreenchange", sync);
    return () => document.removeEventListener("fullscreenchange", sync);
  }, []);
  const toggleFocus = async () => {
    if (focusMode) {
      if (document.fullscreenElement) await document.exitFullscreen().catch(() => {});
      setFocusMode(false);
      return;
    }
    setFocusMode(true);
    if (stageRef.current?.requestFullscreen) {
      await stageRef.current.requestFullscreen().catch(() => {/* CSS focus view remains usable. */});
    }
  };
  useEffect(() => {
    const pauseIfPermissionsChanged = (event: Event) => {
      if (event instanceof StorageEvent && event.key !== PHYSIQUE_GOAL_KEY && event.key !== null) return;
      cancelCoachQuestion();
      if (!presetAllowed()) dispatch({type:"pause"});
    };
    window.addEventListener("storage", pauseIfPermissionsChanged);
    window.addEventListener(PHYSIQUE_GOAL_CHANGED, pauseIfPermissionsChanged);
    return () => { window.removeEventListener("storage", pauseIfPermissionsChanged); window.removeEventListener(PHYSIQUE_GOAL_CHANGED, pauseIfPermissionsChanged); };
  }, [session.workout.id, newPreset]);
  const [showOpening, setShowOpening] = useState(false);
  const [showGoal, setShowGoal] = useState(false);
  const [openingStarting, setOpeningStarting] = useState(false);
  const openingAttempt = useRef(0);
  const [athletePortrait, setAthletePortrait] = useState<string | null>(null);
  const [athleteError, setAthleteError] = useState<string | null>(null);
  const athletePicker = useRef<HTMLInputElement>(null);
  const dismissOpening = useCallback(() => {
    setShowOpening(false);
    try { window.sessionStorage.setItem("m3-v2-entrance-seen", "1"); }
    catch { /* session-only; do not block training */ }
  }, []);
  const [voiceOn, setVoiceOn] = useState(true);
  // New audio uses the exact approved Marcus preset. Keep it opt-in until
  // Will has personally heard the new take; existing coaching never changes.
  const [motivationEnabled, setMotivationEnabled] = useState(false);
  const motivationMemory = useRef({key: "", start: 0, last: -1000, ordinals: {} as Record<string, number>});
  const motivationPreviewIndex = useRef(0);
  useEffect(() => {
    try { setMotivationEnabled(window.localStorage.getItem("m3-flex:marcus-motivation:v1") === "on"); } catch { /* off by default */ }
    preloadRecordedCoachAudio(MOTIVATION_URL);
  }, []);
  const toggleMotivation = () => {
    if (motivationEnabled) stopRecordedCoachAudio("motivation");
    setMotivationEnabled(!motivationEnabled);
    try { window.localStorage.setItem("m3-flex:marcus-motivation:v1", motivationEnabled ? "off" : "on"); } catch { /* session-only */ }
  };
  // Coaching and demonstration are separate roles. Keep the previous rig mode available.
  const [splitCoachDemo, setSplitCoachDemo] = useState(true);
  const [preferIndependentDemo, setPreferIndependentDemo] = useState(false);
  const [previewExerciseId, setPreviewExerciseId] = useState<string | null>(null);
  const voiceControl = useVoiceControl();
  const [liveCue, setLiveCue] = useState<string | null>(null);
  // Conversation transcripts belong beside the workout, never as subtitles
  // covering the moving coach. Preserve answers when an exercise cue changes.
  const [lastCoachQuestion, setLastCoachQuestion] = useState<string | null>(null);
  const [lastCoachAnswer, setLastCoachAnswer] = useState<string | null>(null);
  const [replyRecording, setReplyRecording] = useState<{motionKey: string; part: TrainerPart} | null>(null);
  const [flexQuestion, setFlexQuestion] = useState("");
  const [voiceError, setVoiceError] = useState<string | null>(null);
  const [boxingStance, setBoxingStance] = useState<BoxingStance>("orthodox");
  const [roundFeedback, setRoundFeedback] = useState<string | null>(null);
  const latestCameraEvidence = useRef<CameraEvidence | null>(null);
  const lastCameraCue = useRef<string | null>(null);
  const cameraTrackingKey = JSON.stringify([runId.current, workout.id, session.exerciseIndex, session.setIndex, session.phase, session.running, boxingStance]);
  const cameraContext = useRef<{key: string; permitted: () => boolean}>({key:cameraTrackingKey, permitted:()=>false});
  cameraContext.current = {key:cameraTrackingKey, permitted:()=>session.running && session.phase === "work" && presetAllowed()};
  const readCameraEvidence = () => currentCameraEvidence(latestCameraEvidence.current,
    cameraContext.current.key, cameraFrameSnapshot(), cameraContext.current.permitted(), performance.now());
  const lastDirectedCue = useRef("");
  const coachingClock = useRef({ key: "", start: 0, last: "" });
  const coachTalkBusy = useRef(false);
  const [flexThinking, setFlexThinking] = useState(false);
  const coachDialogue = useRef<string[]>([]);
  // Explicit same-device opt-in; the key is never React state or local storage.
  const [localClient] = useState(() => createLocalCoachClient());
  const [questionResolver] = useState(() => createCoachQuestionResolver(localClient));
  const localPairInput = useRef<HTMLInputElement>(null);
  const localPairGeneration = useRef(0);
  const localPairStatus = useRef<"off" | "checking" | "paired" | "unavailable">("off");
  const [localPairLabel, setLocalPairLabel] = useState<"off" | "checking" | "paired" | "unavailable">("off");
  const [localPairMessage, setLocalPairMessage] = useState<string | null>(null);
  const [localModelUsed, setLocalModelUsed] = useState(false);
  const [modelInterpreted, setModelInterpreted] = useState(false);
  const [voicePilotStatus,setVoicePilotStatus]=useState<"idle"|"generating"|"ready"|"failed"|"exhausted">("idle");
  const voicePilotUrl=useRef<string|null>(null);
  const voicePilotGeneration=useRef(0);
  const clearVoicePilot=()=>{
    voicePilotGeneration.current++;
    stopRecordedCoachAudio("marcus-free-pilot");
    if(voicePilotUrl.current){URL.revokeObjectURL(voicePilotUrl.current);voicePilotUrl.current=null;}
    setVoicePilotStatus("idle");
  };
  const questionGeneration = useRef(0);
  const pendingAnswerAudio = useRef(false);
  const currentSessionIdentity = useRef("");
  currentSessionIdentity.current = JSON.stringify([runId.current,workout.id,session.exerciseIndex,session.setIndex,session.phase,session.running,voiceOn]);
  const readCurrentCoachContext = useRef<(() => LocalCoachContext) | null>(null);
  const cancelCoachQuestion = () => {
    questionGeneration.current++;
    clearVoicePilot();
    questionResolver.cancel();
    if (pendingAnswerAudio.current) { pendingAnswerAudio.current = false; stopMarcusTrainer(); }
    coachTalkBusy.current = false;
    setFlexThinking(false);
    setLiveCue(cue => cue === `${FLEX_NAME} is thinking…` ? null : cue);
  };
  const updatePairStatus = (status: typeof localPairStatus.current) => {
    localPairStatus.current = status;
    setLocalPairLabel(status);
    if (status !== "paired") setLocalModelUsed(false);
  };
  const disconnectLocalModel = () => {
    localPairGeneration.current++;
    localClient.disconnect();
    cancelCoachQuestion();
    if (localPairInput.current) localPairInput.current.value = "";
    updatePairStatus("off");
    setLocalPairMessage(null);
  };
  const localModelAllowed = () => hydrated && !cardioPreview && !isCardioPreviewPage() &&
    window.location.origin === FLEX_LOCAL_ORIGIN;
  const pairLocalModel = async () => {
    if (!localModelAllowed() || session.running || safetyHoldRef.current) return;
    const entry = localPairInput.current;
    const key = entry?.value ?? "";
    if (entry) entry.value = "";
    const attempt = ++localPairGeneration.current;
    cancelCoachQuestion();
    setLocalPairMessage(null);
    if (!localClient.pair(key)) { updatePairStatus("unavailable"); setLocalPairMessage(localHealthMessage("not-paired")); return; }
    updatePairStatus("checking");
    const status = await localClient.healthDetailed();
    if (attempt !== localPairGeneration.current) return;
    if (status !== "connected") localClient.disconnect();
    updatePairStatus(status === "connected" ? "paired" : "unavailable");
    setLocalPairMessage(status === "connected" ? null : localHealthMessage(status));
  };
  const generateVoicePilot=async()=>{
    if(!localModelAllowed()||!localClient.hasVoicePilot()||session.running||safetyHoldRef.current||!voiceOn||coachTalkBusy.current||voicePilotStatus==="generating")return;
    clearVoicePilot();
    const attempt=voicePilotGeneration.current;
    const identity=currentSessionIdentity.current;
    setVoicePilotStatus("generating");
    const result=await localClient.generateVoicePilot();
    if(attempt!==voicePilotGeneration.current||identity!==currentSessionIdentity.current||safetyHoldRef.current)return;
    if(result.status==="ready"){
      voicePilotUrl.current=URL.createObjectURL(result.audio);
      setVoicePilotStatus("ready");
    }else setVoicePilotStatus(result.status==="exhausted"?"exhausted":"failed");
  };
  const playVoicePilot=()=>{
    if(!voicePilotUrl.current||!voiceOn||session.running||safetyHoldRef.current||coachTalkBusy.current)return;
    stopMarcusCue();stopMarcusTrainer();stopMarcusPreview();stopRecordedCoachAudio("motivation");stopFridayPremiumCue();stopCoachReply();
    const attempt=voicePilotGeneration.current;
    void playNativeRecordedCoachAudio(voicePilotUrl.current,"marcus-free-pilot").then(started=>{
      if(!started&&attempt===voicePilotGeneration.current)setVoiceError("Generated voice could not play. The existing recording test remains available.");
    });
  };
  useEffect(()=>()=>{voicePilotGeneration.current++;stopRecordedCoachAudio("marcus-free-pilot");
    if(voicePilotUrl.current)URL.revokeObjectURL(voicePilotUrl.current);
  },[]);
  // State/permission changes invalidate an answer, but timer ticks within the
  // same session phase do not: refresh the context before publishing instead.
  useEffect(() => {
    cancelCoachQuestion();
    questionResolver.clearContext();
  }, [workout.id,session.exerciseIndex,session.setIndex,session.phase,session.running,voiceOn,safetyHold]);
  useEffect(() => {
    // Never leave a pairing prompt pending when a workout or private preview
    // begins, a symptom hold is raised, or training options are closed.
    if (localPairStatus.current === "checking" && (session.running || safetyHold || cardioPreview || !advanced)) disconnectLocalModel();
  }, [session.running,safetyHold,cardioPreview,advanced]);
  useEffect(() => {
    if (!voiceControl.listening) cancelCoachQuestion();
  }, [voiceControl.listening]);
  useEffect(() => () => {
    questionGeneration.current++;
    localPairGeneration.current++;
    questionResolver.cancel();
    localClient.disconnect();
  }, [localClient,questionResolver]);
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
  const receiveObservation = useCallback((observed: CameraEvidence | null) => {
    latestCameraEvidence.current = observed;
    const current = readCameraEvidence();
    if (current?.cue) {
      lastCameraCue.current = current.cue;
      setLiveCue(current.cue);
    } else if (!current && lastCameraCue.current) {
      const oldCue = lastCameraCue.current;
      lastCameraCue.current = null;
      setLiveCue(previous => previous === oldCue ? "Camera observation unavailable. Follow your approved workout controls." : previous);
    }
  }, []);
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
      const previewPage = isCardioPreviewPage();
      const storageKey = previewPage ? V2_CARDIO_PREVIEW_SAVE : V2_LOCAL_SAVE;
      const raw = window.localStorage.getItem(storageKey);
      if (raw) {
        const saved = JSON.parse(raw) as {
          version?: number;
          savedOn?: string;
          workoutId?: string;
          runId?: string;
          actualWeights?: Record<string, number>;
          session?: Partial<V2Session>;
        };
        const s = saved.session;
        const oldSource = SOURCE_WORKOUTS.find(w => w.id === saved.workoutId && w.exercises.length > 6);
        const oldActive = oldSource?.exercises[Math.max(0,Math.min(oldSource.exercises.length-1,Number.isInteger(s?.exerciseIndex)?s!.exerciseIndex!:0))];
        const migrated = oldSource ? compactSessions(oldSource).find(w=>w.exercises.some(e=>e.id===oldActive?.id)) : undefined;
        if (oldSource) {
          // Preserve the exact prior long-session snapshot before converting it.
          const archiveKey = storageKey+":archive:"+String(saved.savedOn)+":"+oldSource.id;
          if (!window.localStorage.getItem(archiveKey)) window.localStorage.setItem(archiveKey,raw);
        }
        const savedWorkout = migrated ?? (previewPage && saved.workoutId === LOW_IMPACT_CARDIO.id ? LOW_IMPACT_CARDIO : undefined) ?? ALL_V2_WORKOUTS.find((item) => item.id === saved.workoutId) ?? (saved.workoutId ? restoreCombatStudy(saved.workoutId) : undefined) ?? (saved.workoutId ? restoreGoalSession(saved.workoutId, {clearance:"cleared",priorities:[]}) : undefined);
        // Never let yesterday's phone snapshot override today's prescribed
        // workout. Version 1 had no date stamp, so it is intentionally not
        // restored after this fix.
        if (saved.version === 2 && saved.savedOn === mountainDayKey() && savedWorkout && s) {
          const exIdx = Math.max(0, Math.min(
            savedWorkout.exercises.length - 1,
            migrated ? Math.max(0,migrated.exercises.findIndex(e=>e.id===oldActive?.id)) : Number.isInteger(s.exerciseIndex) ? s.exerciseIndex! : 0,
          ));
          const setIdx = Math.max(0, Math.min(
            savedWorkout.exercises[exIdx].sets - 1,
            Number.isInteger(s.setIndex) ? s.setIndex! : 0,
          ));
          const restored: V2Session = {
            ...createV2Session(savedWorkout),
            workout: savedWorkout,
            mode: savedWorkout.circuit ? "coach" : V2_VIEWPOINTS.some((v) => v.id === s.mode) ? s.mode! : "coach",
            phase: s.phase === "complete" ? "complete" : s.phase === "work" ? "work" : s.phase && ["warmup","rest","transition","cooldown"].includes(s.phase) && Number.isFinite(s.phaseSecondsLeft) && Number(s.phaseSecondsLeft) > 0 ? s.phase : "ready",
            exerciseIndex: exIdx,
            setIndex: setIdx,
            elapsedSeconds:
              typeof s.elapsedSeconds === "number" && Number.isFinite(s.elapsedSeconds)
                ? Math.max(0, Math.floor(s.elapsedSeconds))
                : 0,
            running: false,
            phaseSecondsLeft: s.phase && ["warmup","work","rest","transition","cooldown"].includes(s.phase) && Number.isFinite(s.phaseSecondsLeft) && Number(s.phaseSecondsLeft) > 0 ? Math.floor(Number(s.phaseSecondsLeft)) : null,
            completedSetIds: Array.isArray(s.completedSetIds)
              ? s.completedSetIds.filter((id): id is string => typeof id === "string" && (!migrated || migrated.exercises.some(e=>id.startsWith(e.id+":"))))
              : [],
            targetWeights:
              s.targetWeights && typeof s.targetWeights === "object" && !Array.isArray(s.targetWeights)
                ? s.targetWeights
                : {},
            setResults:
              s.setResults && typeof s.setResults === "object" && !Array.isArray(s.setResults)
                ? s.setResults
                : {},
          };
          if (typeof saved.runId === "string" && saved.runId) runId.current = saved.runId;
          if (saved.actualWeights && typeof saved.actualWeights === "object" && !Array.isArray(saved.actualWeights))
            setActualWeights(Object.fromEntries(Object.entries(saved.actualWeights).filter(([,v])=>typeof v==="number" && Number.isFinite(v) && v>=0)));
          setWorkoutId(savedWorkout.id);
          dispatch({ type: "restore", session: restored });
        }
      }
    } catch {
      // Storage may be unavailable; use the in-memory session in that case.
    }
    if (!runId.current) runId.current = crypto.randomUUID();
    setHydrated(true);
  }, []);

  useEffect(() => {
    if (!hydrated) return;
    try {
      window.localStorage.setItem(isCardioPreviewPage() ? V2_CARDIO_PREVIEW_SAVE : V2_LOCAL_SAVE, JSON.stringify({
        version: 2,
        savedOn: mountainDayKey(),
        workoutId: session.workout.id,
        runId: runId.current,
        actualWeights,
        session: { ...session, running: false },
      }));
    } catch {
      // Private-browsing/storage restrictions must never prevent training.
    }
  }, [session, hydrated, actualWeights]);

  useEffect(() => {
    if (!hydrated || isCardioPreviewPage()) return;
    const refresh = () => {
      try { setHistoryLogs(readWorkoutLogs(window.localStorage)); setHistoryReadable(true); }
      catch { setHistoryLogs([]); setHistoryReadable(false); }
    };
    const onStorage = (event: StorageEvent) => {
      if (event.key===FLEX_HISTORY_KEY || event.key===null) refresh();
    };
    refresh();
    window.addEventListener("storage",onStorage);
    window.addEventListener("focus",refresh);
    return () => {
      window.removeEventListener("storage",onStorage);
      window.removeEventListener("focus",refresh);
    };
  }, [hydrated]);

  useEffect(() => {
    if (!hydrated || isCardioPreviewPage() || !runId.current) return;
    const log=historySnapshot(runId.current,mountainDayKey(),session,actualWeights);
    const fingerprint=JSON.stringify([log.id,log.ended,log.sets]);
    if (fingerprint===lastLogFingerprint.current || (!log.sets.length && !log.ended)) return;
    try {
      saveWorkoutLog(window.localStorage,log);
      lastLogFingerprint.current=fingerprint;
      setHistoryError("");
      setHistoryLogs(readWorkoutLogs(window.localStorage));
      setHistoryReadable(true);
    } catch { setHistoryReadable(false); setHistoryLogs([]); setHistoryError("Workout history could not be saved. Your current session is still available."); }
  }, [hydrated,session,actualWeights]);

  useEffect(() => {
    if (!session.running || (circuit && (!voiceOn || audioCycle !== motionCycle || (motionPhase && playingCycle !== motionCycle)))) return;
    if (!circuit) {
      const timer = window.setInterval(() => dispatch({ type: "tick" }), 1000);
      return () => window.clearInterval(timer);
    }
    // Keep partial active seconds across video buffering/loop events. Still
    // hold time when sound or matching moving playback is unavailable.
    const clock = circuitClock.current;
    clock.activate(motionCycle, performance.now());
    const timer = window.setInterval(() => {
      if (clock.sample(performance.now())) dispatch({ type: "tick" });
    }, 100);
    return () => {
      window.clearInterval(timer);
      clock.hold(performance.now());
    };
  }, [session.running, circuit, motionPhase, motionCycle, playingCycle, voiceOn, audioCycle]);

  useEffect(() => {
    setLiveCue(null);
  }, [session.exerciseIndex, session.workout.id]);

  useEffect(() => () => {
    stopMarcusCue();
    stopRecordedCoachAudio("motivation"); stopMarcusTrainer(); stopMarcusPreview();
    stopCoachReply();
    interruptLiveFlex();
    stopListening();
    stopDetailedExerciseSpeech();
    stopFridayPremiumCue();
  }, []);

  const exercise = sessionExercise(session);
  const media = approvedCoachMedia(exercise);
  const recoveredMedia = recoveredMotionFor(exercise);
  const cycleHold = movementCycleHold(exercise?.motionKey);
  const candidatePreview = originalMovementCycleHold(exercise?.motionKey) ? undefined : sessionDemoPreview(exercise);
  const previewOpen = !!candidatePreview && previewExerciseId === exercise?.id && !session.running;
  useEffect(() => { setPreviewExerciseId(null); }, [session.workout.id, session.exerciseIndex, session.running]);
  const preload = nextApprovedCoachMedia(session.workout.exercises, session.exerciseIndex);
  useEffect(() => {
    if (!hydrated) return;
    if (circuit) {
      const next = session.phase === "warmup" ? workout.exercises[0] : session.phase === "transition" ? exercise : workout.exercises[session.exerciseIndex + 1] ?? (session.setIndex + 1 < (exercise?.sets ?? 0) ? workout.exercises[0] : workout.circuit?.cooldown);
      preloadMarcusTrainer(exercise?.motionKey);
      preloadMarcusTrainer(next?.motionKey);
    }
    preloadFridayPremiumCue(exercise?.motionKey);
    preloadFridayPremiumCue(session.workout.exercises[session.exerciseIndex + 1]?.motionKey);
  }, [hydrated, session.workout.id, session.exerciseIndex, exercise?.motionKey, circuit, session.phase, session.setIndex, workout]);
  const targetWeight = exercise ? session.targetWeights[exercise.id] ?? 0 : 0;
  const warmups = exercise ? warmupPlanFor(exercise, targetWeight, 5) : [];
  const setEntries = exercise ? session.setResults[exercise.id] ?? [] : [];
  const priorStrength = useMemo(() => previousStrengthSessions(historyLogs,exercise,runId.current,mountainDayKey()),
    [historyLogs,exercise,runId.current,session.workout.id,session.phase]);
  const lastStrength = priorStrength[0];
  const lastSet = lastStrength?.sets.find(set=>set.set===session.setIndex+1);
  const loadReview = reviewRecordedLoad(priorStrength,exercise,historyReadable && presetAllowed() && !safetyHold && readSavedPhysiqueGoal().clearance==="cleared");
  // Reuse is an explicit paused, pre-workout target action, never an actual
  // set entry, automatic load change, or bypass of movement permissions.
  const allowReuseLoad = session.phase==="ready" && !session.running && !safetyHold &&
    historyReadable && loadReview.previousLoad!==null && presetAllowed();

  const captureReps = (evidence: CameraEvidence) => {
    const observed = readCameraEvidence();
    if (!observed || observed.frameId !== evidence.frameId || observed.kind !== "reps" ||
        exercise?.category !== "strength") return;
    dispatch({
      type: "set-reps", exerciseId: exercise.id,
      setIndex: session.setIndex, reps: observed.count,
    });
    setLiveCue(`Captured ${observed.count} observed reps. Confirm the count before completing the set.`);
  };

  useEffect(() => {
    if (session.phase === "work" && session.running) setRoundFeedback(null);
  }, [session.phase, session.running, session.setIndex, session.exerciseIndex, exercise?.motionKey]);

  // This runs only when the session enters a new phase or set, never per camera
  // frame. Observed form feedback remains separate and confidence-gated.
  useEffect(() => {
    if ((!session.running && session.phase !== "complete") ||
        !exercise || session.phase === "ready") return;
    const eventKey = [
      session.workout.id, session.exerciseIndex, session.setIndex, session.phase,
    ].join(":");
    if (lastDirectedCue.current === eventKey && !circuit) return;
    lastDirectedCue.current = eventKey;
    // A new movement must not inherit the previous movement's spoken cue.
    stopRecordedCoachAudio("motivation"); stopMarcusTrainer(); stopMarcusPreview();
    stopMarcusCue();
    stopFridayPremiumCue();
    stopDetailedExerciseSpeech();


    let message = "";
    const setupCue = exercise.cues[0] ?? "Get into a stable starting position.";
    const movementCue = exercise.cues[1] ?? "Move with smooth, controlled technique.";
    const breathingCue = exercise.cues[2] ?? "Breathe steadily and keep your form controlled.";
    if (session.phase === "warmup" || session.phase === "cooldown") {
      message = `${exercise.name}. ${setupCue} ${movementCue} ${breathingCue}`;
    } else if (session.phase === "work") {
      const focusedCue = session.setIndex === 0
        ? `${movementCue} ${breathingCue}`
        : (session.setIndex % 2 === 1 ? movementCue : breathingCue);
      message = `${exercise.name}. Set ${session.setIndex + 1} of ${exercise.sets}. Target: ${exercise.reps ?? `${exercise.seconds ?? 30} seconds`}.${targetWeight > 0 ? ` Working weight: ${targetWeight} pounds.` : ""} ${setupCue} ${focusedCue}${exercise.seconds ? "" : " When your prescribed reps are finished, tap complete set or say complete set with hands-free commands on."}`;
    } else if (session.phase === "rest") {
      message = `Rest ${exercise.restSeconds} seconds. Reset your breathing and prepare for set ${session.setIndex + 1}.`;
    } else if (session.phase === "transition") {
      const setWord = exercise.sets === 1 ? "set" : "sets";
      message = `Next: ${exercise.name}. ${exercise.sets} ${setWord}, ${exercise.reps ?? `${exercise.seconds ?? 30} seconds`}. ${setupCue}`;
    } else if (session.phase === "complete") {
      message = "Workout complete. Good work finishing your session.";
    }

    if (message) {
      if (session.phase === "complete" && motivationEnabled && !safetyHoldRef.current) message = completedMotivation.text;
      setLiveCue(message);
      if (voiceOn) {
        let cancelled = false;
        const announce = async () => {
          const started = (session.phase === "warmup" || session.phase === "cooldown")
            ? await playMarcusTrainer(exercise.motionKey, "full")
            : session.phase === "work"
            ? await playMarcusTrainer(exercise.motionKey, session.setIndex === 0 ? "full" : session.setIndex % 2 === 1 ? "movement" : "breathing")
            : session.phase === "transition"
              ? await playMarcusTrainer(exercise.motionKey, "name")
              : session.phase === "complete" && motivationEnabled && !safetyHoldRef.current
                ? await playRecordedCoachAudio(MOTIVATION_URL, "trainer", completedMotivation.segment)
                : await speakDetailedExerciseWhenReady(message);
          if (cancelled) return;
          if (circuit && started) setAudioCycle(motionCycle);
          setVoiceError(started ? null : "Coach audio could not play. Tap Replay exercise coaching or enable the voice again.");
        };
        void announce();
        return () => {
          cancelled = true;
          if (circuit) setAudioCycle(current => current === motionCycle ? null : current);
          stopRecordedCoachAudio("motivation"); stopMarcusTrainer(); stopMarcusPreview();
          stopFridayPremiumCue();
          stopDetailedExerciseSpeech();
          stopMarcusCue();
        };
      }
    }
  }, [
    session.workout.id, session.exerciseIndex, session.setIndex,
    session.phase, session.running, voiceOn, exercise?.id, circuit, motionCycle,
  ]);

  // The follow-along circuit has its own countdown and warm-up/cooldown
  // reminders. Reuse the existing approved recordings; never synthesize audio.
  const circuitCueMemory = useRef({cycle:"", seen:new Set<string>()});
  useEffect(() => {
    if (!circuit || !session.running || !exercise || !voiceOn) return;
    if (circuitCueMemory.current.cycle !== motionCycle)
      circuitCueMemory.current = {cycle:motionCycle, seen:new Set<string>()};
    const cue = circuitCueAt(session.phase, session.phaseSecondsLeft, exercise.seconds);
    if (!cue || circuitCueMemory.current.seen.has(cue.key)) return;
    circuitCueMemory.current.seen.add(cue.key);
    // Never interrupt an instruction or replay a stale countdown.
    if (audioCycle !== motionCycle || recordedCoachAudioBusy()) return;
    if (cue.part === "ready") {
      setLiveCue("Five seconds. Get ready for " + exercise.name + ".");
      speakDetailedExercise("Five seconds. Get ready.");
    } else if (cue.part === "finish") {
      setLiveCue("Ten seconds left. Keep the movement comfortable and controlled.");
      speakDetailedExercise("Ten seconds left.");
    } else {
      setLiveCue(exercise.name + ". " + (exercise.cues[cue.part === "breathing" ? 2 : 1] ?? "Move smoothly and breathe steadily."));
      void playMarcusTrainer(exercise.motionKey, cue.part);
    }
  }, [circuit, session.running, session.phase, session.phaseSecondsLeft, exercise, voiceOn, motionCycle, audioCycle]);

  // Brief reminders during the set; never infer unseen reps or form.
  useEffect(() => {
    if (circuit || !session.running || !exercise || !["work", "rest"].includes(session.phase)) return;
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
      } else if (!circuit) speakDetailedExercise(message);
    }
  }, [session.elapsedSeconds, session.running, session.phaseSecondsLeft, session.phase, session.setIndex, session.exerciseIndex, session.workout.id, exercise, voiceOn, circuit]);

  // Motivation is deliberately lower priority than exercise guidance and
  // countdowns. No unobserved praise about reps, form, speed or weight.
  useEffect(() => {
    const key = [session.workout.id, session.exerciseIndex, session.setIndex, session.phase].join(":");
    const memory = motivationMemory.current;
    if (memory.key !== key || session.elapsedSeconds < memory.start) {
      stopRecordedCoachAudio("motivation");
      memory.key = key;
      memory.start = session.elapsedSeconds;
      if (session.elapsedSeconds < memory.last) memory.last = -1000;
      return;
    }
    if (!motivationEnabled || !session.running || !voiceOn || safetyHold ||
        safetyHoldRef.current || (circuit && (audioCycle !== motionCycle || (motionPhase && playingCycle !== motionCycle)))) return;
    const clip = motivationAt({
      phase: session.phase, circuit, running: session.running, voiceOn, safetyHold: safetyHoldRef.current,
      busy: recordedCoachAudioBusy() || coachTalkBusy.current || liveSpeechPlaying || liveProviderSpeaking ||
        Boolean(window.speechSynthesis?.speaking),
      elapsed: session.elapsedSeconds - memory.start, remaining: session.phaseSecondsLeft,
      ordinal: memory.ordinals[session.phase] ?? 0, lastSpoken: memory.last, totalElapsed: session.elapsedSeconds,
    });
    if (!clip) return;
    memory.last = session.elapsedSeconds;
    memory.ordinals[session.phase] = (memory.ordinals[session.phase] ?? 0) + 1;
    void playRecordedCoachAudio(MOTIVATION_URL, "motivation", clip.segment);
  }, [session.workout.id, session.exerciseIndex, session.setIndex, session.phase, session.running,
    session.elapsedSeconds, session.phaseSecondsLeft, motivationEnabled, voiceOn, safetyHold,
    circuit, audioCycle, motionCycle, motionPhase, playingCycle, liveSpeechPlaying, liveProviderSpeaking]);

  useEffect(() => {
    if (!voiceOn || safetyHold) stopRecordedCoachAudio("motivation");
    // Stops any preview/running motivation on resume, pause or phase change.
    return () => stopRecordedCoachAudio("motivation");
  }, [session.running, session.workout.id, session.phase, session.exerciseIndex, session.setIndex, voiceOn, safetyHold]);

  // The existing speech recognizer manages Android microphone restarts and
  // ignores the coach's own spoken responses. Workout state remains authoritative.
  useEffect(() => {
    setCommandHandler((command, phrase) => {
      cancelCoachQuestion();
      switch (command) {
        case "start":
        case "resume":
          if (!presetAllowed()) { setLiveCue(permissionMessage()); return; }
          if (session.workout.id.startsWith("goal-v1:") && !restoreGoalSession(session.workout.id, readSavedPhysiqueGoal())) { setLiveCue("Review your saved movement permissions before starting."); return; }
          dispatch({ type: "start" });
          setLiveCue("Workout resumed.");
          return;
        case "pause":
          stopRecordedCoachAudio("motivation"); stopMarcusTrainer(); stopMarcusPreview();
          interruptLiveFlex();
          stopCoachReply();
          stopMarcusCue();
          stopFridayPremiumCue();
          stopDetailedExerciseSpeech();
          dispatch({ type: "pause" });
          setLiveCue("Workout paused.");
          return;
        case "completeSet": {
          if (!session.running || !presetAllowed()) { setLiveCue("Start or resume a permitted workout before completing a set."); return; }
          if (circuit) { setLiveCue("This follow-along interval ends automatically."); return; }
          if (session.phase !== "work") {
            setLiveCue("You are already between sets. The workout will continue automatically.");
            return;
          }
          // Completing a set is not consent to overwrite recorded reps with an
          // estimated, possibly partial camera count. Explicit capture is separate.
          dispatch({ type: "complete-set" });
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
          if (!circuit && session.exerciseIndex + 1 < session.workout.exercises.length) {
            dispatch({ type: "select-exercise", exerciseIndex: session.exerciseIndex + 1 });
            setLiveCue("Next movement selected. Skipped set was not recorded as complete.");
          }
          return;
        case "previous":
          dispatch({
            type: "select-exercise",
            exerciseIndex: Math.max(0, session.exerciseIndex - 1),
          });
          return;
        case "repeat":
          dispatch({ type: "select-exercise", exerciseIndex: session.exerciseIndex });
          return;
        case "showDemo":
          dispatch({ type: "set-mode", mode: "coach" });
          return;
        case "cameraOn":
          setAdvanced(true);
          void startCamera(null);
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
          if (voiceOn && presetAllowed()) {
            if ((session.workout.id === "weekly-fri" || session.workout.id.startsWith("weekly-fri:part-")) && next) {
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
          stopRecordedCoachAudio("motivation"); stopCoachReply();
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
          stopRecordedCoachAudio("motivation"); stopCoachReply();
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
    const readContext = (): LocalCoachContext => {
      const observed = readCameraEvidence();
      const currentResult = exercise ? session.setResults[exercise.id]?.[session.setIndex] : undefined;
      const dialogueBefore = coachDialogue.current.slice(-8);
      const next = session.workout.exercises[session.exerciseIndex + 1];
      return {
        workout: session.workout.title,
        exercise: exercise?.name,
        category: exercise?.category,
        prescribedSeconds: exercise?.seconds,
        movementAllowed: presetAllowed(),
        nutrition: (() => {
          try { return readLocalNutrition(window.localStorage); }
          catch { return undefined; }
        })(),
        previousSet: historyReadable && lastStrength && lastSet
          ? { day: lastStrength.day, set: lastSet.set, reps: lastSet.reps, actualLbs: lastSet.actualLbs }
          : undefined,
        phase: session.phase,
        setNumber: session.setIndex + 1,
        totalSets: exercise?.sets,
        target: exercise?.reps,
        weight: targetWeight ? String(targetWeight) : undefined,
        reps: currentResult?.reps ? String(currentResult.reps) : undefined,
        next: next?.name,
        dialogue: dialogueBefore,
        cues: exercise?.cues,
        restSeconds: exercise?.restSeconds,
        remainingSeconds: session.phaseSecondsLeft,
        camera: observed ? {
          active: true, confidence: observed.confidence, reps: observed.count,
          kind: observed.kind, cue: observed.cue,
        } : {active:false},
      };
    };
    readCurrentCoachContext.current = readContext;
    setConversationHandler((phrase) => {
      // A symptom report takes priority over an in-flight answer or cue.
      if (safetyConcern(phrase)) {
        cancelCoachQuestion();
        questionResolver.clearContext();
        setModelInterpreted(false);
        safetyHoldRef.current = true;
        setSafetyHold(true);
        try { window.localStorage.setItem(SAFETY_HOLD_KEY, "1"); } catch { /* in-memory hold stays active */ }
        stopMarcusCue();
        stopRecordedCoachAudio("motivation"); stopMarcusTrainer(); stopMarcusPreview();
        stopFridayPremiumCue();
        stopDetailedExerciseSpeech();
        stopCoachReply();
        interruptLiveFlex();
        dispatch({type:"pause"});
        if (document.fullscreenElement) void document.exitFullscreen().catch(() => {});
        setFocusMode(false);
        const advice = localCoachReply(phrase, {});
        setLastCoachQuestion(phrase);
        setLastCoachAnswer(advice);
        setReplyRecording(null);
        setLiveCue(advice);
        setFlexThinking(false);
        return;
      }
      if (safetyHoldRef.current) return;
      cancelCoachQuestion(); // a newer explicit question supersedes older inference
      const turn = questionGeneration.current;
      const identity = currentSessionIdentity.current;
      const active = () => turn === questionGeneration.current && identity === currentSessionIdentity.current &&
        !safetyHoldRef.current;

      // A deliberate conversation turn takes priority over canned coaching.
      // Stop current Flex audio so he listens instead of talking over the athlete.
      stopMarcusCue();
      stopRecordedCoachAudio("motivation"); stopMarcusTrainer(); stopMarcusPreview();
      stopFridayPremiumCue();
      stopDetailedExerciseSpeech();
      stopCoachReply();
      interruptLiveFlex();

      const combatRequest = combatStudyRequest(phrase);
      if (combatRequest) {
        questionResolver.clearContext();
        const canReview=hydrated && !cardioPreview && !session.running;
        if (canReview) {setCombatSkill(combatRequest.id);setCombatStudyOpen(true);}
        const answer=canReview
          ? "I opened boxing and kickboxing lessons. Choose a skill for review. Watch first; movement permissions still apply. I will not start or replace an unfinished workout."
          : "Pause or finish your current workout before reviewing a boxing lesson.";
        setModelInterpreted(false);setLastCoachQuestion(phrase);setLastCoachAnswer(answer);setReplyRecording(null);setLiveCue(answer);setFlexThinking(false);
        return;
      }
      const weakRequest = weakPointReviewRequest(phrase);
      if (weakRequest) {
        questionResolver.clearContext();
        const canReview = hydrated && !cardioPreview && !session.running;
        if (canReview) {
          setWeakArea(weakRequest.area);setWeakRecovered(false);setWeakNotice("");setWeakReviewOpen(true);
        }
        const answer=canReview
          ? "I opened optional weak-point review above your workout. Choose an area and check recovery. I won't infer weakness from missing logs or start a workout."
          : "Finish or pause your current session before reviewing an optional weak-point session.";
        setModelInterpreted(false);setLastCoachQuestion(phrase);setLastCoachAnswer(answer);setReplyRecording(null);setLiveCue(answer);setFlexThinking(false);
        return;
      }
      const context = readContext();
      coachTalkBusy.current = true;
      setModelInterpreted(false);
      setLastCoachQuestion(phrase);
      setLastCoachAnswer(null);
      setReplyRecording(null);
      setFlexThinking(true);
      setLiveCue(`${FLEX_NAME} is thinking…`);
      void questionResolver.answer({
        question:phrase,
        readContext:()=>readCurrentCoachContext.current?.() ?? context,
        allowModel:localPairStatus.current === "paired" && localModelAllowed() && !marcusQuestionPart(phrase),
        isCurrent:active,
        scope:identity,
      })
        .then(async (reply) => {
          // A late ordinary answer must never replace a different session or symptom hold.
          if (safetyHoldRef.current) return;
          if (!reply || !active()) return;
          const line = reply.text;
          setModelInterpreted(reply.via === "interpreted");
          if (reply.via === "interpreted") { setLocalModelUsed(true); setLocalPairMessage(null); }
          else if (reply.modelResponded && localPairStatus.current === "paired") {
            setLocalModelUsed(true);
            setLocalPairMessage("Local model responded but did not match a supported question. Flex used built-in coaching.");
          }
          if (reply.modelUnavailable && localPairStatus.current === "paired") {
            // 429/503 are authenticated service responses. Keep the pairing
            // and deterministic fallback, but never automatically retry.
            if (reply.modelFailure === "busy" || reply.modelFailure === "model-unavailable") {
              setLocalModelUsed(false);
              setLocalPairMessage(reply.modelFailure === "busy" ? "Local model busy. Flex used built-in coaching; ask again when ready." : "Local model unavailable. Flex used built-in coaching; check Ollama before asking again.");
            } else {
              localClient.disconnect();
              updatePairStatus("unavailable");
              setLocalPairMessage(reply.modelFailure === "pairing-lost" ? localHealthMessage("key-rejected") : localHealthMessage("unreachable"));
            }
          }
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
            const part = marcusQuestionPart(phrase);
            if (part && active() && presetAllowed() && !safetyHoldRef.current && exercise?.motionKey && hasMarcusTrainer(exercise.motionKey)) {
              pendingAnswerAudio.current = true;
              const started = await playMarcusTrainer(exercise.motionKey, part);
              if (active()) pendingAnswerAudio.current = false;
              if (started && active() && presetAllowed() && !safetyHoldRef.current) {
                setReplyRecording({motionKey: exercise.motionKey, part});
                setVoiceError(null);
                return;
              }
            }
            // No approved exact recording: show the local answer without
            // switching Flex's voice or generating metered speech.
            if (active()) setVoiceError(null);
          }
        })
        .catch(() => {
          if (!active()) return;
          const line=localCoachReply(phrase,readCurrentCoachContext.current?.() ?? context);
          setLastCoachAnswer(line);
          setLiveCue(line);
        })
        .finally(() => {
          if (turn !== questionGeneration.current) return;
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
    session.setIndex, exercise?.id, exercise?.motionKey,
    exercise?.name, exercise?.sets, exercise?.reps, targetWeight, voiceOn, session.phaseSecondsLeft,
    historyReadable, lastStrength, lastSet, session.running, hydrated, cardioPreview,
  ]);

  const toggleVoice = async () => {
    cancelCoachQuestion();
    if (voiceOn) {
      stopCoachReply();
      stopRecordedCoachAudio("motivation"); stopMarcusTrainer(); stopMarcusPreview();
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

    setVoiceOn(false);
    setVoiceError("Marcus audio output is unavailable. Training instructions remain on screen.");
  };

  const pauseWorkout = () => {
    cancelCoachQuestion();
    stopRecordedCoachAudio("motivation"); stopMarcusTrainer(); stopMarcusPreview();
    stopCoachReply();
    interruptLiveFlex();
    stopMarcusCue();
    stopFridayPremiumCue();
    stopDetailedExerciseSpeech();
    dispatch({ type: "pause" });
  };
  const toggleWorkout = () => {
    cancelCoachQuestion();
    if (session.running) { pauseWorkout(); return; }

    if (!presetAllowed()) {
      setWatchDemoKey(null); stopMarcusPreview();
      setLiveCue(permissionMessage());
      // Do not bury the player beneath settings when the user just wants
      // to watch a demo or has a reviewable set of saved permissions.
      return;
    }
    if (session.workout.id.startsWith("goal-v1:") && !restoreGoalSession(session.workout.id, readSavedPhysiqueGoal())) { setLiveCue("Personalized session no longer matches your saved movement permissions. Review your goal settings before starting."); return; }
    // A Start/Resume tap is a browser-approved user gesture. Use it to keep
    // coach audio unlocked across Coach, Shadow, Manual and Glasses scenes.
    unlockRecordedCoachAudio();
    if (voiceControlAvailable() && !voiceControl.listening) startListening();
    lastDirectedCue.current = "";
    dispatch({ type: "start" });
  };

  // Sarah only controls the existing normal V2 session. The unpublished
  // cardio QA preview and candidate never accept remote commands.
  const readSarahState = (): SarahControlState => ({
    hydrated, preview: cardioPreview || isCardioPreviewPage(), circuit,
    allowed: presetAllowed() && (!session.workout.id.startsWith("goal-v1:") ||
      Boolean(restoreGoalSession(session.workout.id, readSavedPhysiqueGoal()))),
    visible: !document.hidden, activated: navigator.userActivation?.hasBeenActive === true,
    mediaReady: voiceOn && audioCycle === motionCycle && (!motionPhase || playingCycle === motionCycle),
    running: session.running, phase: session.phase, index: session.exerciseIndex,
    exerciseCount: workout.exercises.length, exercise: exercise?.name ?? "Workout",
    program: workout.title, secondsRemaining: session.phaseSecondsLeft,
  });
  const sarahState = useRef(readSarahState);
  sarahState.current = readSarahState;
  const sarahPlayer = useRef<SarahPlayer | null>(null);
  sarahPlayer.current = {
    status: () => sarahPublicStatus(sarahState.current()),
    command: async (cmd) => {
      const before = sarahState.current();
      const decision = decideSarahCommand(before, cmd);
      if (!decision.ok || !decision.action) return decision;
      cancelCoachQuestion();
      if (decision.action === "pause") pauseWorkout();
      else if (decision.action === "start") {
        // Do not request microphone/camera permissions from a cross-window command.
        unlockRecordedCoachAudio();
        lastDirectedCue.current = "";
        dispatch({ type: "start" });
      } else {
        // Move to the next station without falsely recording a completed set.
        dispatch({ type: "select-exercise", exerciseIndex: before.index + 1 });
      }
      for (let i = 0; i < 20; i++) {
        const after = sarahState.current();
        if (decision.action === "pause" ? !after.running :
          decision.action === "start" ? after.running : after.index === before.index + 1) return decision;
        await new Promise<void>((resolve) => window.setTimeout(resolve, 75));
      }
      return {ok:false,error:"Player did not confirm the requested action. Check Flex before retrying."};
    },
  };
  useEffect(() => installSarahWorkoutBridge(window, {
    status: () => sarahPlayer.current!.status(),
    command: (command) => sarahPlayer.current!.command(command),
  }), []);

  const skipOpening = () => {
    openingAttempt.current += 1;
    stopMarcusCue();
    stopDetailedExerciseSpeech();
    setOpeningStarting(false);
    dismissOpening();
  };

  const startFromOpening = async () => {
    if (openingStarting) return;
    if (!presetAllowed()) { setLiveCue(permissionMessage()); dismissOpening(); return; }
    if (session.workout.id.startsWith("goal-v1:") && !restoreGoalSession(session.workout.id, readSavedPhysiqueGoal())) { setLiveCue("Review your saved movement permissions before starting."); return; }
    setOpeningStarting(true);
    setVoiceError(null);
    // A Skip tap cancels an in-flight intro, including its pending start.
    const attempt = ++openingAttempt.current;
    const started = await playMarcusCue("intro", true);
    if (attempt !== openingAttempt.current) return;
    if (!presetAllowed()) { dismissOpening(); setOpeningStarting(false); setLiveCue(permissionMessage()); return; }
    if (started) setVoiceOn(true);
    else {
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
    : session.phase === "rest" ? "Rest / get ready" : session.phase === "transition" && circuit ? "Next: " + (exercise?.name ?? "") : exercise?.name ?? "";
  const isFighterMovement = exercise?.category === "boxing" || exercise?.category === "kickboxing";
  const guardClip = isFighterMovement ? coachMotionFor("guardReset") : undefined;
  // A locally staged review candidate is opt-in and never replaces approved media.
  const reviewBand = circuit && cardioPreview && bandReview && workout.id === LOW_IMPACT_CARDIO.id;
  const reviewBandPath = "/media/qa/bandPullApart-review.mp4";
  const usesReviewBand = reviewBand && exercise?.motionKey === "bandPullApart";
  const replacementMedia = balancedMovementReplacement(exercise?.motionKey) ? recoveredMedia : undefined;
  const circuitMedia = usesReviewBand ? (media ? { ...media, url: reviewBandPath } : undefined) : (media ?? replacementMedia);
  const selectedDemo = circuit ? circuitMedia : splitCoachDemo && preferIndependentDemo ? (recoveredMedia ?? media) : (media ?? recoveredMedia);
  const stageMedia = session.phase === "rest" && guardClip ? guardClip : selectedDemo;
  const stableCoachFraming = exercise?.motionKey === "hamstringCurl";
  const stageUsesRecovered = Boolean(recoveredMedia && stageMedia === recoveredMedia);
  // Different athletes may demonstrate the movement; never relabel them as Flex.
  const stageDemoRole = exerciseDemoRole({ reviewCandidate: usesReviewBand, recovered: stageUsesRecovered });
  const nextCircuitExercise = session.phase === "warmup" ? workout.exercises[0] : session.phase === "transition" ? exercise : workout.exercises[session.exerciseIndex + 1] ?? (session.setIndex + 1 < (exercise?.sets ?? 0) ? workout.exercises[0] : workout.circuit?.cooldown);
  const stagePreloadUrl = circuit ? (reviewBand && nextCircuitExercise?.motionKey === "bandPullApart" ? reviewBandPath : nextCircuitExercise ? (approvedCoachMedia(nextCircuitExercise)?.url ?? balancedMovementReplacement(nextCircuitExercise.motionKey)?.url) : undefined) : isFighterMovement
    ? session.phase === "rest" ? media?.url : guardClip?.url
    : preload?.url;
  const guidedVideoPlaying = session.running && (!circuit || voiceOn) && (motionPhase ||
    (session.phase === "rest" && isFighterMovement && Boolean(guardClip)));
  // Full 6s technique demonstrations play seven complete guard-to-guard
  // cycles within the 40s bell. The full-length combo is nearly 1:1.
  const pairedRate = session.phase === "work" && replacementMedia ? balancedMovementRate(exercise?.motionKey, exercise?.seconds) : undefined;
  const videoRate = pairedRate ?? (session.phase === "work" && isFighterMovement && exercise?.seconds === 40
    ? exercise.motionKey === "boxingCombination" ? 1.017 : 1.05
    : 1);
  // Prefer existing audited video demonstrations over procedural motion in split mode.
  // Preserve the approved rig as an explicit alternative; every mode uses the same stage.
  const realTimeRigReady = !circuit && !splitCoachDemo && hasApprovedRealTimeCoach(exercise?.motionKey);
  const stageShowsVideo = Boolean(!realTimeRigReady && stageMedia);
  // Watch-only plays the exact recorded instruction but never dispatches a
  // session action, requests microphone access, starts a timer or creates logs.
  const demoKey = `${motionCycle}:${stageMedia?.url ?? ""}`;
  const canWatchDemo = hydrated && stageShowsVideo && !session.running && !safetyHold &&
    !safetyHoldRef.current && !usesReviewBand && session.phase === "ready";
  const watchingDemo = canWatchDemo && watchDemoKey === demoKey;
  const videoPlaying = guidedVideoPlaying || watchingDemo;
  const stageVoiceAvailable = hydrated && !safetyHold && !safetyHoldRef.current && hasMarcusTrainer(exercise?.motionKey) &&
    (session.phase === "ready" || (session.phase === "work" && presetAllowed())) && !(circuit && session.running);
  // Stops a preview on movement, media, mute, hold, or unmount; a guided
  // replay uses the existing trainer group and its established lifecycle.
  useEffect(() => { return stopMarcusPreview; }, [demoKey, voiceOn, safetyHold, session.running]);
  const replayStageVoice = (direct = false) => {
    if (!stageVoiceAvailable || !voiceOn || safetyHoldRef.current) return;
    stopMarcusCue(); stopRecordedCoachAudio("motivation"); stopMarcusTrainer(); stopMarcusPreview();
    stopFridayPremiumCue(); stopDetailedExerciseSpeech(); stopCoachReply(); interruptLiveFlex();
    setVoiceError(null);
    if (!direct) unlockRecordedCoachAudio();
    void replayMarcusRecording(exercise?.motionKey, !session.running, direct).then(started => {
      setVoiceError(started ? null : direct
        ? "Direct audio could not start. Check media volume and audio output, then retry."
        : "Voice could not play. Tap Direct audio to use your device's media player.");
    });
  };
  const toggleWatchDemo = () => {
    if (!canWatchDemo || safetyHoldRef.current) return;
    if (watchingDemo) { setWatchDemoKey(null); stopMarcusPreview(); return; }
    setWatchDemoKey(demoKey);
    if (voiceOn && stageVoiceAvailable) replayStageVoice(true);
  };

  const flexPresence = resolveFlexPresence({
    thinking: flexThinking,
    speaking: liveSpeechPlaying || recordedSpeechPlaying || liveProviderSpeaking,
    demonstrating: Boolean(stageMedia && videoPlaying),
    listening: voiceControl.listening,
  });

  return (
    <main className="min-h-dvh bg-[#080b0f] text-white">
      <div className={display === "glasses" ? "mx-auto max-w-3xl px-2 py-2" : "mx-auto max-w-6xl px-3 py-3 sm:px-5"}>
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
        <div className="mb-3"><PremiumNav current="/v2" onNavigate={event => {
          if (session.running) { event.preventDefault(); setLiveCue("Pause your workout before leaving Train."); }
        }} /></div>
        <header className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-white/10 bg-[#111820] px-4 py-3">
          <div>
            <p className="text-[10px] font-black uppercase tracking-[.32em] text-cyan-300">
              M3 Flex
            </p>
            <h1 className="mt-1 text-lg font-black tracking-wide">FLEX COACH MIRROR</h1>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {advanced && <a
              href="/rig-qa"
              title="Separate full-body Flex test; does not change your actual workouts"
              className="flex min-h-11 items-center rounded-xl border border-cyan-300/35 bg-cyan-300/10 px-3 text-xs font-black text-cyan-100"
            >
              3D lab · test only
            </a>}
            <button
              type="button"
              hidden={!advanced}
              onClick={() => {
                if (session.running) dispatch({ type: "pause" });
                setShowOpening(true);
                if (voiceOn) void playMarcusCue("intro");
              }}
              className="min-h-11 rounded-xl border border-white/20 bg-white/5 px-3 text-xs font-black text-white/85"
            >
              Replay intro
            </button>
            <button type="button" aria-expanded={advanced} onClick={() => { if (advanced) { clearVoicePilot(); localClient.cancel(); stopCamera(); if (localPairInput.current) localPairInput.current.value = ""; } setAdvanced(v => !v); }}
              className="min-h-11 rounded-xl border border-white/10 px-3 text-xs font-semibold text-white/75">
              {advanced ? "Hide training options" : "Training options"}
            </button>
          <button type="button" aria-expanded={combatStudyOpen} hidden={cardioPreview} disabled={safetyHold}
            onClick={()=>{if(session.running){setLiveCue("Pause or finish the current workout before reviewing lessons.");return;}setCombatStudyOpen(v=>!v);}}
            className="min-h-11 max-w-[48%] rounded-xl border border-cyan-300/30 bg-cyan-300/10 px-3 text-[11px] font-black uppercase leading-tight tracking-wide text-cyan-200">
            Boxing + Kickboxing
          </button>
          </div>
        </header>
        {!session.running && !cardioPreview && <details data-testid="balanced-week" className="mt-3 rounded-2xl border border-cyan-300/25 bg-[#111820] px-4 py-3">
          <summary className="cursor-pointer text-sm font-black text-cyan-100">My low-impact training week · {balancedDay().day}: {balancedDay().title}</summary>
          <p className="mt-2 text-xs font-bold text-white/90">{LOW_IMPACT_RULE}</p>
          <p className="mt-1 text-xs text-white/65">Build toward the suggested time at a comfortable pace. Start shorter if needed. Add the optional cardio separately; these are not continuous class runtimes. Keep clinician restrictions and existing movement permissions in effect.</p>
          <div className="mt-3 grid gap-2 sm:grid-cols-2">
            {BALANCED_WEEK.map(day => {
              const current = day.day === balancedDay().day;
              const planned = day.workoutId ? ALL_V2_WORKOUTS.find(item => item.id === day.workoutId) : undefined;
              return <section key={day.day} className={`rounded-xl border p-3 ${current ? "border-cyan-300/50 bg-cyan-300/10" : "border-white/10 bg-black/20"}`}>
                <p className="text-xs font-bold text-cyan-100">{day.day}{current ? " · Today" : ""} · {day.target}</p>
                <p className="mt-1 text-sm font-bold text-white">{day.title}</p>
                <p className="mt-1 text-xs text-white/65">{day.note}</p>
                {planned && <button type="button" disabled={safetyHold || !(canReplaceUnstarted || (hydrated && session.phase === "complete"))} className="mt-2 min-h-11 w-full rounded-xl border border-cyan-300/30 px-3 text-xs font-bold text-cyan-100 disabled:opacity-40" onClick={() => {
                  if (safetyHoldRef.current || session.running || !(canReplaceUnstarted || (hydrated && session.phase === "complete"))) return;
                  resetSession(planned);
                  setLiveCue(planned.title + " loaded for review. Check every movement and permission before Start.");
                }}>Load {day.day === "Thursday" ? "mobility" : "session"} for review</button>}
              </section>;
            })}
          </div>
          <p className="mt-2 text-xs text-white/60">Loading a plan never starts training. Finish the current session before replacing it. Your original workout library remains available.</p>
        </details>}
        {!session.running && !cardioPreview && !safetyHold && <section data-testid="weak-point-review" className="mt-3 rounded-2xl border border-cyan-300/25 bg-[#111820] px-4 py-3">
          <button type="button" aria-expanded={weakReviewOpen} onClick={()=>{setWeakReviewOpen(v=>!v);setWeakRecovered(false);setWeakNotice("");}} className="min-h-11 w-full text-left text-sm font-black text-cyan-100">Optional rest-day &amp; weak-point training</button>
          {weakReviewOpen && <div className="space-y-3">
            <p className="text-xs text-white/75">Full rest is always an option. For gentle active recovery, review your existing mobility plan in My low-impact training week. For a short extra session, choose one area; fewer recorded sets are not proof of muscle weakness.</p>
            <label className="block text-xs font-bold text-white/80">Muscle group
              <select aria-label="Weak-point muscle group" value={weakArea} onChange={e=>{setWeakArea(e.target.value as GoalArea | "");setWeakRecovered(false);setWeakNotice("");}} className="mt-1 min-h-11 w-full rounded-xl border border-white/15 bg-[#111920] px-3 text-sm">
                <option value="">Choose an area</option>
                {WEAK_POINT_AREAS.map(area=><option key={area} value={area}>{area}</option>)}
              </select>
            </label>
            {weakReview?.recordedSets7!=null && <p className="text-xs text-white/70">{weakReview.recordedSets7} matching recorded sets in the last 7 calendar days. Records may be incomplete and cannot establish recovery.</p>}
            <label className="flex items-start gap-2 text-xs text-white/80"><input type="checkbox" checked={weakRecovered} onChange={e=>{setWeakRecovered(e.target.checked);setWeakNotice("");}} className="mt-0.5 h-5 w-5"/> I feel recovered, have no concerning symptoms or unusual fatigue, and the proposed movement stays within my existing permissions.</label>
            <p role="status" data-testid="weak-point-review-status" className="text-xs text-cyan-100">{weakNotice || (weakReview ? weakMessages[weakReview.status] : "Loading saved history…")}</p>
            {weakReview?.workout && <div className="rounded-xl border border-white/15 p-3">
              <p className="text-xs font-bold text-white/90">Review only · one comfortable set per movement</p>
              <ul className="mt-2 space-y-1 text-xs text-white/75">{weakReview.workout.exercises.map(e=><li key={e.id}>{e.name}</li>)}</ul>
            </div>}
            {!weakCanReplace && <p className="text-xs text-amber-100">Finish the current session before replacing it.</p>}
            <button type="button" data-testid="load-weak-point-review" disabled={!weakReview?.workout || !weakRecovered || !weakCanReplace} onClick={loadWeakReview} className="min-h-11 w-full rounded-xl border border-cyan-300/30 px-3 text-xs font-black text-cyan-100 disabled:opacity-40">Load optional session for review</button>
          </div>}
        </section>}
        {!session.running && !cardioPreview && !safetyHold && combatStudyOpen && <section data-testid="combat-study" className="mt-3 space-y-3 rounded-2xl border border-cyan-300/25 bg-[#111820] px-4 py-3">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-sm font-black text-cyan-100">Boxing &amp; kickboxing lessons</h2>
            <button type="button" onClick={()=>setCombatStudyOpen(false)} className="min-h-11 px-3 text-xs text-white/75">Close</button>
          </div>
          <label className="block text-xs font-bold text-white/80">Choose a skill
            <select aria-label="Combat lesson skill" value={combatSkill} onChange={e=>setCombatSkill(e.target.value)} className="mt-1 min-h-11 w-full rounded-xl border border-white/15 bg-[#111920] px-3 text-sm">
              {COMBAT_LESSON_GROUPS.map(group=><optgroup key={group.title} label={group.title}>{group.ids.map(id=><option key={id} value={id}>{combatStudyExercise(id)?.name ?? id}</option>)}</optgroup>)}
            </select>
          </label>
          <p className="text-xs text-white/70">Review one skill at a time. With restricted movement settings, demonstrations are watch-only; do not perform standing, pivoting or kicking drills without clearance.</p>
          <p role="status" data-testid="combat-study-status" className="text-xs text-cyan-100">{!canLoadCombatStudy ? "Finish the current session before replacing it." : !selectedCombatStudy ? "A matching approved demonstration is not available." : "Matching approved demonstration available. Load for review; Start is separate."}</p>
          <button type="button" data-testid="load-combat-study" disabled={!canLoadCombatStudy || !selectedCombatStudy} onClick={loadCombatStudy} className="min-h-11 w-full rounded-xl border border-cyan-300/30 px-3 text-xs font-black text-cyan-100 disabled:opacity-40">Load skill for review</button>
          <button type="button" disabled={!canLoadCombatStudy} onClick={()=>{
            if(!canLoadCombatStudy)return;
            const source=V2_WORKOUTS.find(w=>w.id==="boxing-kickboxing");
            if(!source)return;
            resetSession(rotatingSession(source,trainingWeek()));
            dispatch({type:"set-mode",mode:"shadow"});
            setCombatStudyOpen(false);
            setLiveCue("Original boxing rotation loaded for review. Check movement permissions before Start.");
          }} className="min-h-11 w-full rounded-xl border border-white/15 px-3 text-xs font-bold text-white/80 disabled:opacity-40">Load original boxing rotation</button>
        </section>}
        {advanced && !session.running && <div className="mt-3 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-cyan-300/25 bg-cyan-300/[.07] px-4 py-3">
          <div>
            <p className="text-xs font-black text-cyan-200">Your shorter training sessions · maximum 6 movements.</p>
            <p className="mt-1 text-xs text-white/65">Today's session: {todaySession().title} · {todaySession().exercises.length} movements. Longer routines rotate across separate days; the full library is preserved.</p>
          </div>
          <button
            type="button"
            onClick={() => {
              if (session.running) { setLiveCue("Pause the current workout before switching."); return; }
              const day = todaySession();
              resetSession(day);
              setLiveCue(day.title + " loaded. Review the movements and warm up appropriately before starting.");
            }}
            className="min-h-11 rounded-xl bg-cyan-300 px-4 text-xs font-black text-black"
          >
            Load today's session
          </button>
        </div>}
        {safetyHold && <section role="alert" className="mt-3 rounded-xl border border-amber-300/50 bg-amber-300/10 p-4">
          <p className="font-bold text-amber-100">Workout paused for safety</p>
          <p className="mt-1 text-sm text-white/80">{lastCoachAnswer || "A symptom was reported. Stop the movement and get appropriate medical advice before resuming."}</p>
          <button type="button" onClick={() => {
            safetyHoldRef.current = false; setSafetyHold(false);
            try { window.localStorage.removeItem(SAFETY_HOLD_KEY); } catch {}
            setShowGoal(true);
            setLiveCue("Safety notice acknowledged. Recheck clinician-approved movement permissions before starting.");
          }} className="mt-3 min-h-11 rounded-xl border border-amber-300/40 px-3 text-sm text-amber-100">Acknowledge and review movement permissions</button>
        </section>}
        {(advanced || showGoal) && <div className="mt-3 rounded-2xl border border-cyan-300/25 bg-[#111820] p-3">
          <button type="button" aria-expanded={showGoal} onClick={() => setShowGoal(v => !v)} className="min-h-11 w-full rounded-xl border border-cyan-300/30 px-3 text-left text-sm font-bold text-cyan-100">{showGoal ? "Close physique goals" : "My physique goal & recommended workouts"}</button>
          {showGoal && <PhysiqueGoal onLoadAdaptive={next => {
            if (!hydrated || session.running || (session.phase !== "complete" && (session.phase !== "ready" || session.elapsedSeconds > 0 || session.completedSetIds.length > 0))) return;
            const validated = restoreGoalSession(next.id, readSavedPhysiqueGoal());
            if (!validated) { setLiveCue("Save valid movement permissions before loading a personalized session."); return; }
            resetSession(validated);
            setLiveCue("Personalized session loaded for review. Verify setup, restrictions and loads before Start.");
            setShowGoal(false);
          }} canLoad={hydrated && !session.running && (session.phase === "complete" || (session.phase === "ready" && session.elapsedSeconds === 0 && session.completedSetIds.length === 0))} onLoadWorkout={id => {
            if (!hydrated || session.running || (session.phase !== "complete" && (session.phase !== "ready" || session.elapsedSeconds > 0 || session.completedSetIds.length > 0))) return;
            const source = V2_WORKOUTS.find(w => w.id === id);
            if (!source) return;
            const next = rotatingSession(source, trainingWeek());
            resetSession(next);
            setLiveCue("Recommended workout loaded for review. Check every movement and press Start only when ready.");
            setShowGoal(false);
          }} />}
        </div>}
        {athleteError && (
          <p role="alert" className="mt-2 rounded-xl border border-amber-300/30 bg-amber-300/10 px-3 py-2 text-xs text-amber-100">
            {athleteError}
          </p>
        )}

        <div className="mt-3 grid gap-3">
          <section ref={stageRef} data-testid="flex-training-stage" data-display={display} data-mode={session.mode} data-light={edgeLight ? mirrorLight(session.phase, session.running, safetyHold) : "off"} style={{borderColor:edgeLight ? mirrorLight(session.phase, session.running, safetyHold) : undefined}} className={focusMode
            ? "fixed inset-0 z-50 flex h-dvh flex-col overflow-auto border-2 bg-[#070c12] text-white"
            : "flex min-h-[440px] flex-col self-start overflow-hidden rounded-2xl border-2 border-white/10 bg-[#070c12]"}>
            <div className="flex items-center justify-between gap-3 border-b border-white/10 p-3">
              <div className="min-w-0">
                <p className="text-xs font-semibold text-cyan-200">{stageShowsVideo && stageDemoRole !== "flex" ? "Athlete demo · Flex coaching" : "Flex coaching"} · {session.phase}</p>
                <h2 className="text-lg font-black leading-tight sm:text-2xl">{stageTitle}</h2>
                <p className="mt-1 text-xs text-white/75">{exercise?.seconds ? `${exercise.seconds}s` : exercise?.reps ?? ""} · Set {Math.min(session.setIndex+1,exercise?.sets??1)}/{exercise?.sets??1}{targetWeight>0 ? ` · ${targetWeight} lb target`:""}</p>
                {lastSet && lastSet.actualLbs!==null && lastSet.reps!==null && ["ready","work","rest"].includes(session.phase) &&
                  <p data-testid="flex-last-set" className="mt-1 text-[11px] text-white/55">Last set {lastSet.set}: {lastSet.actualLbs} lb × {lastSet.reps}{lastSet.corrected?" (corrected)":""}</p>}
              </div>
              <button type="button" aria-label={focusMode?"Exit full-screen training":"Full-screen training"} onClick={() => void toggleFocus()} className="grid size-11 shrink-0 place-items-center rounded-xl border border-white/15" >
                {focusMode?<Minimize className="size-5"/>:<Maximize className="size-5"/>}
              </button>
            </div>
            <div className={focusMode ? "relative flex min-h-[220px] flex-1 flex-col bg-black" : display === "mirror" ? "relative h-[min(70dvh,820px)] min-h-[280px] bg-black" : "relative h-[min(56dvh,620px)] min-h-[260px] bg-black"}>
            {/* Live lip-sync is not approved; never display a simulated talking face. */}
            {realTimeRigReady && <M3GymRenderer session={session} />}
            {stageShowsVideo && stageMedia && (
              <CoachMotion
                key={circuit ? motionCycle : stageMedia.url}
                url={seekableExerciseVideoUrl(stageMedia.url)}
                playing={videoPlaying}
                rate={videoRate}
                stableFraming={stableCoachFraming}
                cycleKey={circuit ? motionCycle : `${session.workout.id}:${session.exerciseIndex}:${session.setIndex}:${session.phase === "rest" ? "rest" : "work"}`}
                onPlaybackState={circuit ? (playing) => setPlayingCycle(current => playing ? motionCycle : current === motionCycle ? null : current) : undefined}
                preloadUrl={seekableExerciseVideoUrl(stagePreloadUrl)}
                className="absolute inset-0 h-full w-full"
                label={exerciseDemoLabel(stageDemoRole, exercise?.name ?? "movement")}
              />
            )}
            {!realTimeRigReady && !stageMedia && (
              <div
                className="absolute inset-0 grid place-items-center bg-[#070c12] p-5"
                data-testid="motion-pending-stage"
                aria-label={`Approved motion pending for ${exercise?.name ?? "movement"}`}
              >
                <div className="max-w-sm rounded-2xl border border-white/15 bg-black/45 p-4 text-center">
                  <p className="text-sm font-black text-cyan-200">{cycleHold ? "Demonstration needs correction" : "Demonstration awaiting review"}</p>
                  <p className="mt-2 text-xs text-white/70">{cycleHold ? cycleHold.reason : "Flex can explain the prescribed exercise, but a verified matching video is not available. Do not copy an unrelated movement."}</p>
                  {cycleHold ? <><p className="mt-3 text-xs text-white/90">{cycleHold.sequence}</p><p className="mt-2 text-xs text-amber-200">Skip if you need a verified demonstration. Follow only medically cleared movements.</p></> : exercise?.cues[0] && <p className="mt-3 text-xs text-white/90">{exercise.cues[0]}</p>}
                </div>
              </div>
            )}
            </div>
            {safetyHold && <p role="alert" className="border-t border-amber-300/40 px-3 py-2 text-sm font-bold text-amber-200">Workout held for safety. Stop the movement and exit full-screen to review permissions.</p>}
            {circuit && !LOW_IMPACT_CARDIO_DRAFT.releaseReady && <p className="px-3 py-1 text-xs text-amber-200">Development QA preview: not released.</p>}
            <div className="border-t border-white/10 p-3">
              <div className="rounded-xl bg-black/60 p-2">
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
                      disabled={session.phase === "complete"}
                      className="flex min-h-11 items-center justify-center gap-2 rounded-xl bg-cyan-300 px-4 text-xs font-black uppercase text-black disabled:opacity-35"
                      aria-label={session.running ? "Pause workout" : "Start workout"}
                    >
                      {session.running ? <Pause className="size-5" /> : <Play className="size-5" />}
                      <span>{session.running ? "Pause" : session.phase==="ready" ? "Start" : "Resume"}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => { if (session.running && presetAllowed()) dispatch({ type: "complete-set" }); }}
                      disabled={circuit || session.phase !== "work" || !session.running || !presetAllowed()}
                      className="grid size-11 place-items-center rounded-xl bg-white/15 disabled:opacity-35"
                      aria-label="Complete set and advance"
                    >
                      <Check className="size-5" />
                    </button>
                    {advanced && <button
                      type="button"
                      disabled={session.running}
                      onClick={() => resetSession(workout)}
                      className="grid size-11 place-items-center rounded-xl bg-white/15"
                      aria-label="Reset workout"
                    >
                      <RotateCcw className="size-5" />
                    </button>}
                  </div>
                </div>
                <div className="mt-2 flex flex-wrap items-center justify-between gap-2 text-[11px]" role="status" data-flex-presence={flexPresence}>
                  <span className="text-cyan-200">{flexPresence === "demonstrating" ? "Video playing · voice between cues" : coachPresenceDuringDemo({ presence: flexPresence, splitCoachDemo, stageShowsVideo, role: stageDemoRole }) ?? FLEX_PRESENCE_LABEL[flexPresence]}</span>
                  <span className="text-white/50">{voiceOn ? <>Voice · {FLEX_VOICE_NAME}</> : "Voice · muted"}</span>
                  <button type="button" onClick={() => void toggleVoice()} className="min-h-9 rounded-lg border border-white/15 px-2 text-white/80" aria-label={voiceOn ? "Mute coach" : "Unmute coach"}>{voiceOn ? <Volume2 className="size-4"/> : <VolumeX className="size-4"/>}</button>
                </div>
                {stageVoiceAvailable && voiceOn && <div className="mt-2 flex gap-2">
                  <button type="button" data-testid="replay-stage-voice" onClick={() => replayStageVoice()}
                    className="min-h-11 flex-1 rounded-lg border border-cyan-300/30 px-2 text-xs font-bold text-cyan-100">Replay Flex voice</button>
                  <button type="button" data-testid="direct-stage-voice" onClick={() => replayStageVoice(true)}
                    className="min-h-11 rounded-lg border border-white/15 px-3 text-xs font-bold text-white/80" title="Play the same recording through device media audio">Direct audio</button>
                </div>}
                {canWatchDemo && <button type="button" data-testid="watch-demo" aria-pressed={watchingDemo}
                  onClick={toggleWatchDemo}
                  className="mt-2 min-h-11 w-full rounded-lg border border-cyan-300/30 px-3 text-sm font-bold text-cyan-100">
                  {watchingDemo ? "Pause demonstration" : voiceOn && stageVoiceAvailable ? "Watch with Flex voice" : "Watch demonstration"}
                </button>}
                {watchingDemo && <p data-testid="watch-only-status" role="status" className="mt-1 text-xs text-cyan-100">Watch only · workout timer and logging are off. Do not perform a restricted movement.</p>}
                {!presetAllowed() && !session.running && <div className="mt-2 space-y-2" data-testid="workout-permission-actions">
                  <p className="text-xs text-amber-100">{safetyHold ? "Workout held for safety." : "This workout is not permitted by your saved movement settings."}</p>
                  {permittedCandidate && <div className="rounded-lg border border-cyan-300/25 p-2">
                    <p className="text-xs text-white/75">Saved individual permissions: {permittedCandidate.exercises.map(e=>e.name).join(" · ")}.</p>
                    <button type="button" data-testid="load-permitted-session" onClick={loadPermittedForReview}
                      className="mt-2 min-h-11 w-full rounded-lg bg-cyan-300 px-3 text-xs font-bold text-black">Load permitted workout for review</button>
                    <p className="mt-1 text-[11px] text-white/60">Review the exact setup and limits. Loading does not start.</p>
                  </div>}
                  <button type="button" onClick={() => { if (focusMode) void toggleFocus(); setShowGoal(true); window.scrollTo({top:0,behavior:"smooth"}); }} className="min-h-10 rounded-lg border border-amber-300/40 px-3 text-xs text-amber-100">Review movement permissions</button>
                </div>}
                {!safetyHold && (!liveCue || (session.running && !recordedSpeechPlaying && session.elapsedSeconds % 25 < 6)) && <p className="mt-1 text-xs text-white/60" data-testid="mirror-motivation">{mirrorMotivation(session.phase, session.running, session.elapsedSeconds, safetyHold)}</p>}
                {voiceError && <p data-testid="stage-voice-error" role="alert" className="mt-1 text-xs text-amber-200">{voiceError}</p>}
                {historyError && <p role="alert" className="mt-2 text-xs text-amber-200">{historyError}</p>}
                {session.phase === "complete" && <a href="/progress" className="mt-2 block rounded-xl border border-cyan-300/30 p-2 text-center text-sm font-bold text-cyan-100">Review workout history</a>}
                {circuit && session.phase === "transition" && <p className="mt-2 text-xs font-bold text-cyan-100">Recovery · put down your weights and prepare the next station. Pause if you need more time.</p>}
                {circuit && session.running && (!voiceOn || audioCycle !== motionCycle) && <p role="status" className="mt-2 text-xs text-amber-200">Waiting for approved Marcus coaching. Enable voice or pause and resume to retry. Workout time is held.</p>}
                {circuit && session.running && motionPhase && playingCycle !== motionCycle && <p role="status" className="mt-2 text-xs text-amber-200">Waiting for the matching moving demonstration. Workout time is held.</p>}
                {liveCue && (
                  <p data-testid="flex-live-cue" role="status" aria-live="polite" className="mt-2 max-h-24 overflow-y-auto border-t border-white/10 pt-2 text-xs leading-relaxed text-cyan-100">{liveCue}</p>
                )}
              </div>
            </div>
            <FlexMusic safetyHold={safetyHold} />
          </section>

          <aside className={advanced ? "grid items-start gap-3 md:grid-cols-2" : "hidden"} aria-label="Training options">
            <section className="rounded-2xl border border-white/10 bg-white/[.035] p-3">
              <label className="block text-xs font-bold text-white/75">Display
                <select aria-label="Display" value={display} onChange={event => setDisplay(event.target.value as MirrorDisplay)} className="mt-2 min-h-11 w-full rounded-lg border border-white/15 bg-[#111920] px-3 text-sm">
                  <option value="phone">Phone / tablet</option><option value="mirror">Mirror / TV</option><option value="glasses">Glasses-compatible screen</option>
                </select>
              </label>
              <label className="mt-3 flex items-center gap-2 text-xs text-white/80"><input type="checkbox" checked={edgeLight} onChange={event=>setEdgeLight(event.target.checked)} /> Phase edge light</label>
              <p className="mt-2 text-xs text-white/50">Same workout and moving demonstration. Screen lighting only; external LEDs and wearable display connections are not verified.</p>
            </section>
            <section className="rounded-2xl border border-white/10 bg-white/[.035] p-3">
              <p className="mb-2 text-sm font-bold">Optional movement tracking</p>
            <V2TrainingCamera
              session={session}
              trackingKey={cameraTrackingKey}
              permitted={presetAllowed()}
              onObservation={receiveObservation}
              onRepCapture={captureReps}
              stance={boxingStance}
              onRoundSummary={reportRound}
            />
            </section>
            <section className="rounded-3xl border border-white/10 bg-white/[.035] p-3">
              <div className="mb-3 flex items-center justify-between gap-2 rounded-2xl border border-white/10 bg-black/35 p-2">
                <div className="flex items-center gap-2">
                  <img src={COACH_REFERENCE} alt="Flex, your approved personal coach" className="size-14 rounded-xl border border-cyan-300/25 object-cover object-top" />
                  {athletePortrait && (
                    <img src={athletePortrait} alt="Your approved athlete avatar" className="size-11 rounded-xl border border-white/20 object-cover object-top" />
                  )}
                  <p className="max-w-28 text-[10px] font-black leading-tight text-white/75">
                    {athletePortrait ? "Flex · Coach + your athlete" : "Flex · Your coach"}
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
              <p className="px-1 text-xs font-semibold text-white/70">Training view</p>
              <div className="mt-2 grid grid-cols-2 gap-2">
                {V2_VIEWPOINTS.map((mode) => {
                  const Icon = modeIcon[mode.id];
                  const active = session.mode === mode.id;
                  return (
                    <button
                      key={mode.id}
                      aria-pressed={active}
                      data-training-mode={mode.id}
                      type="button"
                      disabled={circuit && mode.id !== "coach"}
                      onClick={() => dispatch({ type: "set-mode", mode: mode.id })}
                      className={`min-h-11 rounded-xl border p-2 text-left ${
                        active
                          ? "border-cyan-300 bg-cyan-300/15"
                          : "border-white/10 bg-black/25"
                      }`}
                    >
                      <Icon className={`size-5 ${active ? "text-cyan-300" : "text-white/55"}`} />
                      <p className="mt-1 text-xs font-bold">{mode.label}</p>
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

            {advanced && (
              <section className="rounded-3xl border border-cyan-300/20 bg-cyan-300/[.04] p-3">
                <p className="text-[10px] font-black uppercase tracking-[.18em] text-cyan-200">Flex · Personal coach</p>
                <a href="/demo-library" target="_blank" rel="noopener noreferrer" className="mt-3 flex min-h-11 items-center justify-center rounded-xl border border-cyan-300/30 bg-cyan-300/10 px-3 text-xs font-black text-cyan-100" onClick={(event) => { if (session.running) { event.preventDefault(); setLiveCue("Pause the workout before browsing the library."); } }}>Browse exercise demonstrations (new tab)</a>
                {splitCoachDemo && recoveredMedia && media && <button type="button" aria-pressed={preferIndependentDemo} onClick={() => setPreferIndependentDemo(value=>!value)} disabled={session.running} className="mt-2 min-h-11 w-full rounded-xl border border-cyan-300/30 px-3 text-xs font-bold text-cyan-100 disabled:opacity-40">{preferIndependentDemo ? "Switch to approved Flex demonstration" : "Use reviewed athlete demonstration"}</button>}
                {candidatePreview && <div className="mt-3 rounded-xl border border-white/15 bg-black/30 p-3" data-testid="session-demo-review">
                  <p className="text-xs font-bold text-cyan-100">{candidatePreview.credit ? "Filmed reference" : "Cinematic candidate"} · {candidatePreview.name}</p>
                  {candidatePreview.credit && <a href={candidatePreview.creditUrl} target="_blank" rel="noopener noreferrer" className="mt-1 block text-[11px] text-cyan-200 underline">{candidatePreview.credit}</a>}
                  <p className="mt-1 text-[11px] text-white/65">General exercise reference only. Not approved for technique, injury adaptations or prescribed training. Pause before viewing.</p>
                  <button type="button" disabled={session.running} aria-expanded={previewOpen} onClick={() => {setPreviewExerciseId(previewOpen ? null : exercise.id);}} className="mt-2 min-h-11 w-full rounded-xl border border-cyan-300/30 px-3 text-xs font-bold text-cyan-100 disabled:opacity-40">{previewOpen ? "Close candidate review" : "Preview matching candidate"}</button>
                  {previewOpen && <video key={candidatePreview.slug} src={seekableExerciseVideoUrl(candidatePreview.url)} controls muted playsInline loop preload="metadata" className="mt-2 aspect-video w-full rounded-lg bg-black object-contain" aria-label={candidatePreview.name + " review only"} />}
                </div>}
                <p className="mt-1 text-xs leading-relaxed text-white/65">Flex remains your coach and voice. Reviewed athletes may demonstrate the exact prescribed exercise. Different athletes never change the coach; unrelated movements and unreviewed clips are not substituted.</p>
                <button type="button" aria-pressed={splitCoachDemo} onClick={() => setSplitCoachDemo((value) => !value)} className={`mt-3 min-h-11 w-full rounded-xl border px-3 text-xs font-black ${splitCoachDemo ? "border-cyan-300 bg-cyan-300/15 text-cyan-100" : "border-white/15 bg-black/40 text-white/80"}`}>
                  {splitCoachDemo ? "Video demonstrations · active (switch to original rig)" : "Original rig · active (switch to video demonstrations)"}
                </button>
                <p className="mt-3 text-xs text-white/65">Recorded Marcus coaching. Live talking-avatar and lip-sync are not released.</p>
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
              <details className="mt-3 rounded-xl border border-white/10 p-3">
                <summary className="cursor-pointer text-xs font-bold text-white/80">New Flex encouragement · preview</summary>
                <p className="mt-2 text-xs text-white/60">New Marcus recordings. Listen first, then enable optional reminders during training.</p>
                <button type="button" data-testid="preview-marcus-motivation" disabled={!voiceOn || session.running || safetyHold} className="mt-2 min-h-11 w-full rounded-xl border border-cyan-300/25 px-3 text-xs font-bold text-cyan-100 disabled:opacity-40" onClick={() => {
                  if (safetyHoldRef.current || session.running) return;
                  stopRecordedCoachAudio("motivation"); stopMarcusTrainer(); stopMarcusPreview(); stopMarcusCue();
                  stopFridayPremiumCue(); stopDetailedExerciseSpeech(); stopCoachReply(); interruptLiveFlex();
                  const clip = MARCUS_MOTIVATION[motivationPreviewIndex.current++ % MARCUS_MOTIVATION.length]!;
                  unlockRecordedCoachAudio();
                  setVoiceError(null);
                  void playRecordedCoachAudio(MOTIVATION_URL, "motivation", clip.segment).then(started => {
                    if (!started) setVoiceError("New Marcus recording could not start. Check your media volume.");
                  });
                }}>Play next phrase</button>
                <button type="button" data-testid="toggle-marcus-motivation" aria-pressed={motivationEnabled} onClick={toggleMotivation} className="mt-2 min-h-11 w-full rounded-xl border border-white/15 px-3 text-xs font-bold text-cyan-100">
                  {motivationEnabled ? "Encouragement on" : "Enable encouragement"}
                </button>
              </details>
              {(hasMarcusTrainer(exercise?.motionKey) || hasFridayPremiumCue(exercise?.motionKey)) && (
                <button
                  type="button"
                  disabled={(circuit && session.running) || !voiceOn || !["ready", "work"].includes(session.phase)}
                  onClick={() => {
                    stopMarcusCue();
                    stopRecordedCoachAudio("motivation"); stopMarcusTrainer(); stopMarcusPreview();
                    stopFridayPremiumCue();
                    stopDetailedExerciseSpeech();
                    const playback = hasMarcusTrainer(exercise?.motionKey) ? playMarcusTrainer(exercise?.motionKey) : playFridayPremiumCue(exercise?.motionKey);
                    void playback.then((started) => {
                      setVoiceError(started ? null : "Exercise coaching could not play. Tap Replay exercise coaching to retry.");
                    });
                  }}
                  className="mt-2 min-h-11 w-full rounded-xl border border-cyan-300/25 px-3 text-xs font-bold text-cyan-100 disabled:opacity-40"
                >
                  Replay exercise coaching
                </button>
              )}
              <p className="mt-2 text-[11px] text-white/45">
                Flex speaks using approved Marcus recordings. Unrecorded answers appear as text.
              </p>
              {advanced && localModelAllowed() && <details className="mt-3 rounded-xl border border-white/10 p-3" data-testid="flex-local-pairing">
                <summary className="cursor-pointer text-xs font-bold text-white/80">Optional local AI · same computer</summary>
                <p className="mt-2 text-xs text-white/65">Pair with your existing M3-FLEX LocalAgent on this computer. Only hard-to-interpret fitness questions are sent to the local model. Flex keeps workout records, permissions and the approved voice in this app.</p>
                <p role="status" data-testid="flex-local-status" className="mt-2 text-xs font-bold text-cyan-100">
                  {localPairLabel === "paired" ? (localModelUsed ? "Local gateway connected · model responded this session" : "Local gateway connected · model not yet verified") :
                    localPairLabel === "checking" ? "Checking local gateway… Respond to the browser’s local-network prompt if it appears." :
                    localPairLabel === "unavailable" ? "Local gateway unavailable. Built-in coaching still works." : "Not connected · built-in coaching active"}
                </p>
                {localPairMessage && <p data-testid="flex-local-diagnostic" className="mt-2 text-xs leading-relaxed text-white/75">{localPairMessage}</p>}
                <p className="mt-2 text-[11px] text-white/55">On the same computer, start your existing LocalAgent gateway, use its one-session key, and choose Pair. Never share the key. If you decline local-network access, built-in coaching remains available.</p>
                {localPairLabel !== "paired" && <form className="mt-2 flex flex-wrap gap-2" onSubmit={event=>{event.preventDefault();void pairLocalModel();}}>
                  <input ref={localPairInput} type="password" autoComplete="off" spellCheck={false} aria-label="Local gateway pairing key" maxLength={64} className="min-h-11 min-w-0 flex-1 rounded-xl border border-white/15 bg-black/35 px-3 text-xs" placeholder="One-session pairing key"/>
                  <button type="submit" disabled={session.running || safetyHold || localPairLabel === "checking"} className="min-h-11 rounded-xl border border-cyan-300/30 px-3 text-xs font-bold text-cyan-100 disabled:opacity-40">Pair</button>
                </form>}
                {localPairLabel === "paired" && <button type="button" data-testid="flex-test-local-ai" disabled={flexThinking || session.running || safetyHold} onClick={() => { if (!session.running && !safetyHoldRef.current && !coachTalkBusy.current) submitCoachConversation("Can you give me a quick pep talk?"); }} className="mt-2 min-h-11 w-full rounded-xl border border-cyan-300/30 px-3 text-xs font-bold text-cyan-100 disabled:opacity-40">Test local AI response</button>}
                {localPairLabel==="paired" && (localClient.hasVoicePilot() || voicePilotStatus!=="idle") && <div className="mt-2 rounded-xl border border-white/15 p-3 text-xs">
                  <p className="font-bold text-cyan-100">Marcus generated voice · limited trial</p>
                  <p className="mt-1 text-white/70">Sends only a fixed test sentence to HeyGen. No personal answers or records. Up to three free generations per API workspace; no paid fallback.</p>
                  {voicePilotStatus!=="ready" && <button type="button" data-testid="flex-test-generated-marcus" disabled={session.running||safetyHold||!voiceOn||flexThinking||voicePilotStatus==="generating"||!localClient.hasVoicePilot()} onClick={()=>void generateVoicePilot()} className="mt-2 min-h-11 w-full rounded-xl border border-cyan-300/30 px-3 font-bold text-cyan-100 disabled:opacity-40">{voicePilotStatus==="generating"?"Generating voice test…":"Generate free Marcus test"}</button>}
                  {voicePilotStatus==="ready" && <button type="button" data-testid="flex-play-generated-marcus" disabled={session.running||safetyHold||!voiceOn||flexThinking} onClick={playVoicePilot} className="mt-2 min-h-11 w-full rounded-xl border border-cyan-300/30 px-3 font-bold text-cyan-100 disabled:opacity-40">Play newly generated Marcus test</button>}
                  {voicePilotStatus==="failed" && <p className="mt-1 text-amber-200" role="status">Voice test unavailable. No automatic retry or paid call was made.</p>}
                  {voicePilotStatus==="exhausted" && <p className="mt-1 text-amber-200" role="status">Free voice allowance exhausted. Recorded coaching and written answers still work.</p>}
                </div>}
                {(localPairLabel === "paired" || localPairLabel === "checking") && <button type="button" onClick={disconnectLocalModel} className="mt-2 min-h-11 w-full rounded-xl border border-white/15 px-3 text-xs font-bold">Disconnect local AI</button>}
              </details>}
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
                  {!flexThinking && modelInterpreted && <p data-testid="flex-local-interpreted" className="mt-2 text-xs text-white/60">Question interpreted locally · answer from Flex's recorded context.</p>}
                  {!flexThinking && lastCoachAnswer && voiceOn && !replyRecording && <p className="mt-2 text-xs text-white/60">Written answer · Flex has no approved recording for this response.</p>}
                  {replyRecording && <p data-testid="flex-marcus-reply" className="mt-2 text-xs font-bold text-cyan-200">Approved Marcus recording · {replyRecording.part === "full" ? "full technique" : replyRecording.part}. The written answer is separate from the recording.</p>}
                  {!flexThinking && lastCoachAnswer && voiceOn && replyRecording && presetAllowed() && (
                    <button type="button" onClick={() => { if (!presetAllowed()) { setReplyRecording(null); return; } setVoiceError(null); stopCoachReply(); stopRecordedCoachAudio("motivation"); stopMarcusTrainer(); stopMarcusPreview(); void playMarcusTrainer(replyRecording.motionKey, replyRecording.part).then(started => { if (!started) setVoiceError("Marcus recording could not start. Your written answer is above."); }); }}
                      aria-label="Replay Flex answer"
                      className="mt-3 min-h-10 rounded-lg border border-cyan-300/25 px-3 text-xs font-bold text-cyan-100">
                      Replay Marcus instruction
                    </button>
                  )}
                </div>
              )}
              {advanced && voiceOn && <button type="button" className="mt-2 min-h-11 w-full rounded-xl border border-white/15 px-3 text-xs font-bold text-cyan-100" onClick={() => { stopCoachReply(); stopRecordedCoachAudio("motivation"); stopMarcusTrainer(); stopMarcusPreview(); stopMarcusCue(); setVoiceError(null); void playMarcusCue("intro").then(started => {setVoiceError(started ? null : "Marcus audio did not start. Check device media volume and try again.");}); }}>Test approved Marcus audio</button>}
              {voiceError && <p className="mt-2 text-xs text-amber-200">{voiceError}</p>}
              {voiceControlAvailable() ? (
                <>
                  <button
                    type="button"
                    onClick={() => {
                      if (voiceControl.listening) { cancelCoachQuestion(); stopListening(); }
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
                    Start or Resume enables hands-free listening with microphone permission. Ask “Flex, how do I do this?” Android recognition restarts after silence while the page is open; background listening depends on phone restrictions.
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
                  placeholder="Ask Flex about reps, form, rest or the next exercise…"
                  aria-label="Ask Flex"
                  className="min-h-11 min-w-0 flex-1 rounded-xl border border-white/10 bg-black/35 px-3 text-xs text-white outline-none placeholder:text-white/35 focus:border-cyan-300/50"
                />
                <button
                  type="submit"
                  disabled={!flexQuestion.trim()}
                  className="min-h-11 rounded-xl bg-cyan-300 px-3 text-xs font-black uppercase text-black disabled:opacity-40"
                >
                  {flexThinking ? "Ask new question" : "Ask Flex"}
                </button>
              </form>
              <p className="mt-1 text-[10px] leading-relaxed text-white/35">
                Ask about sets, form, rest or your next movement. Follow up with “And last time?” or “What about my target?”
              </p>
            </section>

            <section className="rounded-3xl border border-white/10 bg-white/[.035] p-4">
              <label className="text-[10px] font-black uppercase tracking-[.24em] text-white/50">
                Workout
                <select
                  aria-label="Choose workout"
                  value={workoutId}
                  disabled={session.running}
                  onChange={(event) => {
                    if (session.running || event.target.value === session.workout.id) return;
                    const nextWorkout = (cardioPreview && event.target.value === LOW_IMPACT_CARDIO.id ? LOW_IMPACT_CARDIO : ALL_V2_WORKOUTS.find((w) => w.id === event.target.value)) ?? todaySession();
                    resetSession(nextWorkout);
                    setLiveCue(null);
                  }}
                  className="mt-2 min-h-12 w-full rounded-xl border border-white/10 bg-[#111920] px-3 text-sm font-bold text-white"
                >
                  {cardioPreview && !LOW_IMPACT_CARDIO_DRAFT.releaseReady && <option value={LOW_IMPACT_CARDIO.id}>Weighted cardio · QA preview (not released)</option>}
                  {(workout.id.startsWith("goal-v1:") || workout.id.startsWith(COMBAT_STUDY_PREFIX)) && <option value={workout.id}>{workout.title} · {workout.exercises.length} exercises</option>}
                  {ALL_V2_WORKOUTS.map((item) => (
                    <option key={item.id} value={item.id}>{item.title} · {item.exercises.length} exercises</option>
                  ))}
                </select>
              </label>
              <p className="mt-2 text-xs text-white/50">{workout.focus}</p>
              <p className="mt-1 text-xs font-bold text-cyan-100">{LOW_IMPACT_RULE} Treadmill intervals are walking only.</p>
              {newPreset && <p className="mt-2 text-xs text-amber-200">Only train with clearance for the exact demonstrated positions, resistance, transfers and leg loading. Some clips show standing movements and foot-braced rowing. No jumping does not mean no leg loading.</p>}
              {circuit && !LOW_IMPACT_CARDIO_DRAFT.releaseReady && <p role="status" className="mt-2 text-xs text-amber-200">Development QA preview: short demonstrations loop; continuous choreography has not been released. {reviewBand ? "Band pull-apart uses an independent athlete candidate for review. " : ""}Review only unless your clinician has cleared every shown movement.</p>}
              <p className="mt-2 text-xs font-bold text-cyan-200" data-testid="session-movement-count">{workout.exercises.length} movements · maximum 6 per session</p>
              <p className="mt-1 text-xs text-white/55">Do the appropriate medically permitted warm-up and cool-down. Other rotation blocks are for separate training days, not additional exercises today.</p>
              <button type="button" onClick={() => { setShowGoal(true); window.scrollTo({ top: 0, behavior: "smooth" }); }} className="mt-3 flex min-h-11 w-full items-center justify-center rounded-xl border border-cyan-300/30 px-3 text-xs font-bold text-cyan-100">My physique goal and training program</button>
              {session.workout.exercises.some((item) => !approvedCoachMedia(item) && !recoveredMotionFor(item)) && (
                <p role="status" className="mt-2 text-xs text-amber-200">
                  Moving demos still missing: {session.workout.exercises
                    .filter((item) => !approvedCoachMedia(item) && !recoveredMotionFor(item))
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
                      onClick={() => dispatch({ type: "select-exercise", exerciseIndex: index })}
                      className={`flex min-h-11 w-full items-center justify-between gap-2 rounded-xl px-3 text-left text-xs ${
                        selected ? "bg-cyan-300/15 text-cyan-100" : "bg-black/25 text-white/65"
                      }`}
                    >
                      <span>{index + 1}. {item.name}</span>
                      {approved ? (
                        <Check className="size-4 shrink-0 text-emerald-300" />
                      ) : recovered ? (
                        <span className="shrink-0 rounded-full bg-amber-300/10 px-2 py-1 text-[9px] font-black text-amber-200">Independent demo</span>
                      ) : (
                        <span className="shrink-0 rounded-full border border-white/10 px-2 py-1 text-[9px] font-black text-white/45">{movementCycleHold(item.motionKey) ? "Needs correction" : "Motion pending"}</span>
                      )}
                    </button>
                  );
                })}
              </div>
            </section>

            {!presetAllowed() && <button type="button" onClick={() => { setShowGoal(true); window.scrollTo({top:0,behavior:"smooth"}); }} className="min-h-11 w-full rounded-xl border border-amber-300/40 px-3 text-sm text-amber-100">Review movement permissions</button>}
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
                <div className="mt-3 border-t border-white/10 pt-3" data-testid="flex-prior-strength">
                  <p className="text-xs font-bold text-white/80">Previous recorded performance</p>
                  {!historyReadable ? <p className="mt-1 text-xs text-amber-100">History unavailable; no load comparison.</p>
                    : lastStrength ? <>
                      <p className="mt-1 text-[11px] text-white/55">{lastStrength.day}{lastStrength.ended?"":" · incomplete session"} · exact exercise</p>
                      <div className="mt-2 space-y-1">
                        {lastStrength.sets.map((set,index)=><p key={index} className="text-xs text-white/75">
                          Set {set.set}: {set.actualLbs===null?"Weight not logged":set.actualLbs+" lb"} · {set.reps===null?"reps not logged":set.reps+" reps"}{set.corrected?" · corrected":""}
                        </p>)}
                      </div>
                      <p data-testid="flex-load-review" data-status={loadReview.status} className="mt-2 text-xs leading-relaxed text-white/65">{loadReview.message}</p>
                      {allowReuseLoad && <button type="button" data-testid="flex-reuse-load" className="mt-2 min-h-11 w-full rounded-xl border border-cyan-300/25 px-3 text-xs font-bold text-cyan-100"
                        onClick={()=>{
                          if (session.phase!=="ready" || session.running || !presetAllowed() || readSavedPhysiqueGoal().clearance!=="cleared" || loadReview.previousLoad===null) return;
                          dispatch({type:"set-target-weight",exerciseId:exercise.id,weight:loadReview.previousLoad});
                        }}>Use {loadReview.previousLoad} lb as target</button>}
                    </> : <p className="mt-1 text-xs text-white/55">No previous actual sets for this exercise on this device.</p>}
                </div>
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
                {session.mode !== "manual" && setEntries.some(entry => entry?.reps !== null && entry?.reps !== undefined) && (
                  <div data-testid="flex-logged-sets" className="mt-3 border-t border-white/10 pt-3">
                    <p className="text-[10px] font-black uppercase tracking-[.18em] text-white/50">Logged reps</p>
                    <div className="mt-2 flex flex-wrap gap-2">
                      {setEntries.slice(0, exercise.sets).map((entry, index) => entry?.reps !== null && entry?.reps !== undefined ? (
                        <span key={index} className="rounded-lg border border-cyan-300/25 bg-cyan-300/10 px-2 py-1.5 text-xs font-bold text-cyan-100">Set {index + 1}: {entry.reps} reps</span>
                      ) : null)}
                    </div>
                  </div>
                )}
                <div className="mt-4 border-t border-white/10 pt-3">
                    <p className="text-[10px] font-black uppercase tracking-[.24em] text-white/50">Actual sets</p>
                    <div className="mt-2 space-y-2">
                      {Array.from({ length: exercise.sets }, (_, index) => {
                        const entry = setEntries[index];
                        return (
                          <div key={index} className="grid grid-cols-[20px_minmax(0,1fr)_minmax(0,1fr)_auto] items-center gap-1">
                            <span className="text-xs font-black">{index + 1}</span>
                            <input
                              type="number"
                              min="0"
                              inputMode="numeric"
                              value={entry?.reps ?? ""}
                              onChange={(e) => dispatch({
                                type: "set-reps", exerciseId: exercise.id, setIndex: index,
                                reps: e.target.value === "" || !Number.isFinite(Number(e.target.value)) ? null : Math.max(0, Math.floor(Number(e.target.value))),
                              })}
                              className="min-h-10 min-w-0 rounded-xl border border-white/10 bg-[#111920] px-3 text-sm"
                              placeholder="Reps"
                              aria-label={`Set ${index+1} actual reps`}
                            />
                            <input type="number" min="0" inputMode="decimal" aria-label={`Set ${index+1} actual weight pounds`} placeholder="lb actual"
                              value={actualWeights[exercise.id+":"+index] ?? ""}
                              onChange={e=>{const key=exercise.id+":"+index;const raw=e.target.value;setActualWeights(prev=>{const next={...prev};if(raw==="") delete next[key];else if(Number.isFinite(Number(raw)) && Number(raw)>=0)next[key]=Number(raw);return next;});}}
                              className="min-h-10 min-w-0 rounded-xl border border-white/10 bg-[#111920] px-2 text-sm"/>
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
                  </div>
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
          onSkip={skipOpening}
        />
      )}
    </main>
  );
}
