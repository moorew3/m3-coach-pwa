/**
 * CAMERA ENGINE
 * ------------------------------------------------------------------
 * One shared camera + MediaPipe runtime for the whole app.
 *
 * Privacy: everything runs on the device. Frames go from the camera
 * straight into the local model and are thrown away. Nothing is
 * recorded, stored or uploaded, ever.
 *
 * Performance: pose runs on a throttled interval (default ~12 fps) and
 * gestures at half that, both inside requestAnimationFrame so the UI
 * and the coach audio thread are never blocked. If the device cannot
 * keep up, the loop simply skips frames.
 */
import { MoveAnalyzer, emptyMetrics, type LM, type MoveMetrics } from "./analysis";
import { GestureReader, type GestureId } from "./gestures";
import type { PatternId } from "./patterns";

const WASM_BASE = "https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@1.0.1/wasm";
const POSE_MODEL = "https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_lite/float16/latest/pose_landmarker_lite.task";
const GESTURE_MODEL = "https://storage.googleapis.com/mediapipe-models/gesture_recognizer/gesture_recognizer/float16/1/gesture_recognizer.task";

export type CamStatus =
  | "off"
  | "starting"
  | "loading"
  | "live"
  | "denied"
  | "unsupported"
  | "error";

export interface Calibration {
  bodyVisible: boolean;
  upperVisible: boolean;
  lowerVisible: boolean;
  farEnough: boolean;
  upright: boolean;
  bright: boolean;
  ready: boolean;
  prompt: string;
}

export interface CameraSource {
  deviceId: string;
  label: string;
}

export interface CamState {
  status: CamStatus;
  error: string | null;
  /** Browser-visible cameras: phone lenses, laptop webcams, USB cameras, virtual cameras, etc. */
  devices: CameraSource[];
  /** Camera selected by the athlete. Empty means "let the browser choose". */
  selectedDeviceId: string;
  /** Device ID actually delivering the current stream. */
  activeDeviceId: string;
  /** Live landmark set for the overlay (normalised 0–1). */
  landmarks: LM[] | null;
  metrics: MoveMetrics | null;
  pattern: PatternId | null;
  calibration: Calibration;
  calibrating: boolean;
  gesturesOn: boolean;
  overlayOn: boolean;
  /** Last recognised hand shape, e.g. "thumbs up". */
  gestureSeen: string | null;
  lastGesture: GestureId | null;
  lastGestureAt: number;
  fps: number;
  /** Successful decoded pose-frame identity and monotonic observation time. */
  poseFrameId: number;
  poseFrameAt: number | null;
}

const blankCal: Calibration = {
  bodyVisible: false,
  upperVisible: false,
  lowerVisible: false,
  farEnough: false,
  upright: false,
  bright: false,
  ready: false,
  prompt: "Turn the camera on so I can see you.",
};

const initial: CamState = {
  status: "off",
  error: null,
  devices: [],
  selectedDeviceId: "",
  activeDeviceId: "",
  landmarks: null,
  metrics: null,
  pattern: null,
  calibration: blankCal,
  calibrating: false,
  gesturesOn: true,
  overlayOn: true,
  gestureSeen: null,
  lastGesture: null,
  lastGestureAt: 0,
  fps: 0,
  poseFrameId: 0,
  poseFrameAt: null,
};

let cam: CamState = initial;
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());
const set = (patch: Partial<CamState>) => {
  cam = { ...cam, ...patch };
  emit();
};

let video: HTMLVideoElement | null = null;
let stream: MediaStream | null = null;
type PoseModel = {
  detectForVideo: (v: HTMLVideoElement, t: number) => unknown;
  close?: () => void;
};
type HandsModel = {
  recognizeForVideo: (v: HTMLVideoElement, t: number) => unknown;
  close?: () => void;
};
let pose: PoseModel | null = null;
let hands: HandsModel | null = null;
let raf = 0;
let lastPoseVideoTime: number | null = null;
let poseFrameSequence = 0;
let analyzer: MoveAnalyzer | null = null;
const reader = new GestureReader();
let onGesture: ((g: GestureId) => void) | null = null;
let onCue: ((cue: string, m: MoveMetrics) => void) | null = null;
let deviceListenerInstalled = false;
// Only the latest explicit request may own a stream, model or animation loop.
let startGeneration = 0;

export function setGestureHandler(fn: ((g: GestureId) => void) | null) {
  onGesture = fn;
}
export function setCueHandler(fn: ((cue: string, m: MoveMetrics) => void) | null) {
  onCue = fn;
}

export function cameraSupported(): boolean {
  return (
    typeof navigator !== "undefined" &&
    !!navigator.mediaDevices?.getUserMedia &&
    typeof WebAssembly === "object"
  );
}

/** Attach the <video> the component renders (also used as the model input). */
export function attachVideo(el: HTMLVideoElement | null) {
  video = el;
  lastPoseVideoTime = null;
  set({ poseFrameAt: null });
  if (el && stream) el.srcObject = stream;
}

const fallbackCameraLabel = (i: number) => `Camera ${i + 1}`;
const CAMERA_PREF_KEY = "m3-coach-camera-device";

function savedCameraId(): string {
  if (typeof window === "undefined") return "";
  try {
    return window.localStorage.getItem(CAMERA_PREF_KEY) ?? "";
  } catch {
    return "";
  }
}

function rememberCameraId(deviceId: string) {
  if (typeof window === "undefined") return;
  try {
    if (deviceId) window.localStorage.setItem(CAMERA_PREF_KEY, deviceId);
    else window.localStorage.removeItem(CAMERA_PREF_KEY);
  } catch {
    // Storage can be blocked in privacy modes; camera selection still works for this session.
  }
}

export function isPlayStationCamera(source: CameraSource): boolean {
  return /playstation|ps[2345].*camera|ps3 eye|eyetoy/i.test(source.label);
}

/** Friendly source name without tying tracking logic to a specific camera brand. */
export function cameraSourceDisplayName(source: CameraSource): string {
  const label = source.label || "Camera";
  const lower = label.toLowerCase();
  if (isPlayStationCamera(source)) return `PlayStation camera — ${label}`;
  if (/droidcam|iriun|epoccam|camo|phone|virtual camera|obs virtual/i.test(lower))
    return `Phone / virtual camera — ${label}`;
  if (/integrated|built.?in|facetime|internal|front camera/i.test(lower))
    return `Computer camera — ${label}`;
  if (/usb|webcam|logitech|brio|life.?cam|web camera/i.test(lower))
    return `USB / webcam — ${label}`;
  return label;
}

export async function refreshCameraDevices(): Promise<CameraSource[]> {
  if (typeof navigator === "undefined" || !navigator.mediaDevices?.enumerateDevices) return [];
  if (!deviceListenerInstalled && navigator.mediaDevices.addEventListener) {
    deviceListenerInstalled = true;
    navigator.mediaDevices.addEventListener("devicechange", () => {
      void refreshCameraDevices();
    });
  }
  try {
    const all = await navigator.mediaDevices.enumerateDevices();
    const cameras = all
      .filter((d) => d.kind === "videoinput" && d.deviceId)
      .map((d, i) => ({ deviceId: d.deviceId, label: d.label || fallbackCameraLabel(i) }));

    let selectedDeviceId = cam.selectedDeviceId;
    const remembered = savedCameraId();
    if (!selectedDeviceId && remembered && cameras.some((d) => d.deviceId === remembered)) {
      selectedDeviceId = remembered;
    }
    if (selectedDeviceId && !cameras.some((d) => d.deviceId === selectedDeviceId)) {
      selectedDeviceId = "";
      rememberCameraId("");
    }

    set({ devices: cameras, selectedDeviceId });
    return cameras;
  } catch {
    return cam.devices;
  }
}

/**
 * Select any camera the browser exposes. This is intentionally device-agnostic:
 * built-in webcams, USB webcams and virtual-camera drivers all use the same path.
 */
export async function selectCamera(deviceId: string, pattern: PatternId | null = cam.pattern) {
  rememberCameraId(deviceId);
  set({ selectedDeviceId: deviceId });
  if (cam.status !== "live" && cam.status !== "loading" && cam.status !== "starting") return;
  stopCamera();
  await startCamera(pattern, deviceId);
}

/* ------------------------------ calibration ----------------------------- */

const v = (l?: LM) => (l ? (l.visibility ?? 1) : 0);

function calibrate(lm: LM[] | null): Calibration {
  if (!lm || lm.length < 29)
    return { ...blankCal, prompt: "Step into frame — I can't see you yet." };
  const upper = (v(lm[11]) + v(lm[12]) + v(lm[13]) + v(lm[14])) / 4 > 0.6;
  const lower = (v(lm[25]) + v(lm[26]) + v(lm[27]) + v(lm[28])) / 4 > 0.5;
  const head = v(lm[0]) > 0.5;
  const top = Math.min(lm[11].y, lm[12].y);
  const bottom = Math.max(lm[27]?.y ?? 1, lm[28]?.y ?? 1);
  const height = bottom - top;
  const farEnough = height < 0.92 && height > 0.25;
  const shoulderTilt = Math.abs(lm[11].y - lm[12].y);
  const upright = shoulderTilt < 0.12;
  const bright = (v(lm[0]) + v(lm[11]) + v(lm[12])) / 3 > 0.5;

  const prompt = !head
    ? "Point the camera a little higher — I need your head in frame."
    : !lower
      ? "Step back so I can see your knees and ankles."
      : !farEnough
        ? height >= 0.92
          ? "Step back a bit — you're filling the whole frame."
          : "Come closer, you're too far away."
        : !upright
          ? "Keep the camera level and square to you."
          : !bright
            ? "It's a bit dark — add some light in front of you."
            : "Perfect. I can see you.";

  const ready = head && upper && lower && farEnough && upright && bright;
  return {
    bodyVisible: head && upper,
    upperVisible: upper,
    lowerVisible: lower,
    farEnough,
    upright,
    bright,
    ready,
    prompt,
  };
}

/* -------------------------------- runtime ------------------------------- */

type LoadedModels = { pose: PoseModel; hands: HandsModel };

function closeModel(model: { close?: () => void } | null | undefined) {
  try { model?.close?.(); } catch { /* cleanup must not prevent other resource releases */ }
}

function stopStream(target: MediaStream | null) {
  target?.getTracks().forEach((track) => {
    try { track.stop(); } catch { /* still stop the other tracks */ }
  });
}

async function build(isCurrent: () => boolean): Promise<LoadedModels | null> {
  const vision = await import("@mediapipe/tasks-vision");
  if (!isCurrent()) return null;
  const fileset = await vision.FilesetResolver.forVisionTasks(WASM_BASE);
  if (!isCurrent()) return null;
  /* GPU where the device allows it, CPU everywhere else — never fail hard */
  const make = async (delegate: "GPU" | "CPU"): Promise<LoadedModels | null> => {
    let nextPose: LoadedModels["pose"] | null = null;
    let nextHands: LoadedModels["hands"] | null = null;
    try {
      nextPose = (await vision.PoseLandmarker.createFromOptions(fileset, {
        baseOptions: { modelAssetPath: POSE_MODEL, delegate },
        runningMode: "VIDEO",
        numPoses: 1,
        minPoseDetectionConfidence: 0.5,
        minTrackingConfidence: 0.5,
      })) as unknown as LoadedModels["pose"];
      if (!isCurrent()) { closeModel(nextPose); return null; }
      nextHands = (await vision.GestureRecognizer.createFromOptions(fileset, {
        baseOptions: { modelAssetPath: GESTURE_MODEL, delegate },
        runningMode: "VIDEO",
        numHands: 1,
      })) as unknown as LoadedModels["hands"];
      if (!isCurrent()) { closeModel(nextPose); closeModel(nextHands); return null; }
      return { pose: nextPose, hands: nextHands };
    } catch (error) {
      closeModel(nextPose);
      closeModel(nextHands);
      if (!isCurrent()) return null;
      throw error;
    }
  };
  try {
    return await make("GPU");
  } catch {
    return isCurrent() ? await make("CPU") : null;
  }
}

interface PoseOut {
  landmarks?: LM[][];
}
interface HandOut {
  gestures?: { categoryName: string; score: number }[][];
  landmarks?: LM[][];
}

export async function startCamera(
  pattern: PatternId | null,
  requestedDeviceId: string = cam.selectedDeviceId,
) {
  if (cam.status === "live" || cam.status === "starting" || cam.status === "loading") return;
  if (!cameraSupported()) {
    set({ status: "unsupported", error: "This browser can't use the camera for tracking." });
    return;
  }
  const generation = ++startGeneration;
  const isCurrent = () => generation === startGeneration;
  lastPoseVideoTime = null;
  set({ status: "starting", error: null, calibrating: true, poseFrameAt: null });
  if (!isCurrent()) return;
  let selectedDeviceId = requestedDeviceId;
  const openStream = (deviceId: string) => {
    const videoConstraints: MediaTrackConstraints = deviceId
      ? {
          deviceId: { exact: deviceId },
          width: { ideal: 1280 },
          height: { ideal: 720 },
          frameRate: { ideal: 30 },
        }
      : {
          facingMode: "user",
          width: { ideal: 1280 },
          height: { ideal: 720 },
          frameRate: { ideal: 30 },
        };
    return navigator.mediaDevices.getUserMedia({ video: videoConstraints, audio: false });
  };

  let opened: MediaStream;
  try {
    try {
      opened = await openStream(selectedDeviceId);
    } catch (e) {
      if (!isCurrent()) return;
      const name = (e as DOMException)?.name;
      const selectedCameraUnavailable =
        !!selectedDeviceId && (name === "NotFoundError" || name === "OverconstrainedError");
      if (!selectedCameraUnavailable) throw e;

      // A remembered USB / PlayStation camera may be unplugged. Fall back instead of killing the workout.
      selectedDeviceId = "";
      rememberCameraId("");
      set({ selectedDeviceId: "" });
      if (!isCurrent()) return;
      opened = await openStream("");
    }
  } catch (e) {
    if (!isCurrent()) return;
    const denied = (e as DOMException)?.name === "NotAllowedError";
    set({
      status: denied ? "denied" : "error",
      error: denied
        ? "Camera permission was declined — voice and buttons still run the whole session."
        : "That camera couldn't be opened. Check that it is connected and not being used by another app.",
    });
    return;
  }
  if (!isCurrent()) { stopStream(opened); return; }
  stream = opened;
  const activeTrack = opened.getVideoTracks()[0];
  const activeDeviceId = activeTrack?.getSettings().deviceId || selectedDeviceId || "";
  set({
    selectedDeviceId: selectedDeviceId || activeDeviceId,
    activeDeviceId,
  });
  if (!isCurrent()) return;
  await refreshCameraDevices();
  if (!isCurrent()) return;

  if (video) {
    video.srcObject = opened;
    try {
      await video.play();
    } catch {
      /* autoplay guard — the loop retries */
    }
  }
  if (!isCurrent()) return;
  set({ status: "loading" });
  if (!isCurrent()) return;
  let models: LoadedModels | null;
  try {
    models = await build(isCurrent);
  } catch {
    if (!isCurrent()) return;
    stopCamera();
    set({
      status: "error",
      error: "The movement model couldn't load on this device. Voice and buttons still work.",
    });
    return;
  }
  if (!isCurrent() || !models) {
    closeModel(models?.pose);
    closeModel(models?.hands);
    return;
  }
  pose = models.pose;
  hands = models.hands;
  analyzer = pattern ? new MoveAnalyzer(pattern) : null;
  set({ status: "live", pattern, metrics: pattern ? emptyMetrics(pattern) : null });
  if (isCurrent()) loop();
}

export function stopCamera() {
  ++startGeneration;
  cancelAnimationFrame(raf);
  raf = 0;
  stopStream(stream);
  stream = null;
  if (video) video.srcObject = null;
  closeModel(pose);
  closeModel(hands);
  pose = null;
  hands = null;
  analyzer = null;
  reader.reset();
  lastPoseVideoTime = null;
  set({
    status: "off",
    activeDeviceId: "",
    landmarks: null,
    metrics: null,
    poseFrameAt: null,
    calibration: blankCal,
    calibrating: false,
    gestureSeen: null,
  });
}

export function setPattern(pattern: PatternId | null) {
  analyzer = pattern ? new MoveAnalyzer(pattern) : null;
  set({ pattern, metrics: pattern ? emptyMetrics(pattern) : null, poseFrameAt: null });
}

/** Start a fresh rep count (called at the start of each set). */
export function resetReps() {
  if (cam.pattern) setPattern(cam.pattern);
}

export function setGesturesOn(on: boolean) {
  set({ gesturesOn: on });
}
export function setOverlayOn(on: boolean) {
  set({ overlayOn: on });
}
export function setCalibrating(on: boolean) {
  set({ calibrating: on, poseFrameAt: null });
}

/** Snapshot of the current set's tracking, for the workout record. */
export function metricsSnapshot(): MoveMetrics | null {
  return cam.metrics && cam.metrics.confidence > 0 ? cam.metrics : null;
}

/** Synchronous read-only gate for V2's transient observations. */
export function cameraFrameSnapshot() {
  const track = stream?.getVideoTracks()[0];
  return {
    frameId: cam.poseFrameId,
    frameAt: cam.poseFrameAt,
    live: cam.status === "live" && typeof document !== "undefined" && !document.hidden && !!video && !video.paused && video.readyState >= 2 &&
      !!track && track.readyState === "live" && track.enabled && !track.muted,
    calibrated: cam.calibration.ready && !cam.calibrating,
  };
}

const POSE_EVERY = 80; // ms  → ~12 fps
const HAND_EVERY = 160; // ms → ~6 fps
let lastPose = 0;
let lastHand = 0;
let frames = 0;
let fpsAt = 0;

function loop() {
  raf = requestAnimationFrame(loop);
  const el = video;
  const now = performance.now();
  const track = stream?.getVideoTracks()[0];
  // A stopped, frozen, hidden or disconnected feed is not a new observation.
  if (!el || el.paused || el.readyState < 2 || !track || track.readyState !== "live" ||
      !track.enabled || track.muted || (cam.poseFrameAt !== null && now - cam.poseFrameAt > 1200)) {
    if (cam.poseFrameAt !== null) {
      analyzer = cam.pattern ? new MoveAnalyzer(cam.pattern) : null;
      set({ landmarks: null, metrics: null, poseFrameAt: null, calibration: blankCal });
    }
    if (!el || el.paused || el.readyState < 2 || !track || track.readyState !== "live" || !track.enabled || track.muted) return;
  }
  const wall = Date.now();

  if (pose && now - lastPose >= POSE_EVERY && el.currentTime !== lastPoseVideoTime) {
    lastPose = now;
    lastPoseVideoTime = el.currentTime;
    let out: PoseOut | null = null;
    try {
      out = pose.detectForVideo(el, now) as PoseOut;
    } catch {
      analyzer = cam.pattern ? new MoveAnalyzer(cam.pattern) : null;
      set({ landmarks: null, metrics: null, poseFrameAt: null, calibration: blankCal });
      return;
    }
    const lm = out?.landmarks?.[0] ?? null;
    frames += 1;
    if (now - fpsAt > 1000) {
      set({ fps: Math.round((frames * 1000) / (now - fpsAt)) });
      frames = 0;
      fpsAt = now;
    }
    const cal = calibrate(lm);
    const metrics = analyzer ? analyzer.push(lm, wall) : null;
    set({ landmarks: lm, calibration: cal, metrics, poseFrameId: ++poseFrameSequence, poseFrameAt: now });
    if (metrics?.cue && !cam.calibrating) onCue?.(metrics.cue, metrics);
  }

  if (hands && cam.gesturesOn && !cam.calibrating && now - lastHand >= HAND_EVERY) {
    lastHand = now;
    let out: HandOut | null = null;
    try {
      out = hands.recognizeForVideo(el, now) as HandOut;
    } catch {
      return;
    }
    const top = out?.gestures?.[0]?.[0];
    const name = top && top.score > 0.6 ? top.categoryName : null;
    const wrist = out?.landmarks?.[0]?.[0]?.x ?? null;
    const fired = reader.read(name, wrist, wall);
    if (reader.seen !== cam.gestureSeen) set({ gestureSeen: reader.seen });
    if (fired) {
      set({ lastGesture: fired, lastGestureAt: wall });
      onGesture?.(fired);
    }
  }
}

/* --------------------------------- react -------------------------------- */

import { useSyncExternalStore } from "react";

export function useCamera(): CamState {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => cam,
    () => initial,
  );
}