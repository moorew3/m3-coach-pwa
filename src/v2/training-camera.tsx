import { Camera, CameraOff, RefreshCw, ScanEye } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import {
  attachVideo, cameraFrameSnapshot, cameraSupported, setCalibrating, setPattern, startCamera,
  stopCamera, useCamera,
} from "@/lib/vision/camera";
import { patternFor } from "@/lib/vision/patterns";
import { KickTracker, type KickKind, type KickSnapshot } from "./kick-tracker";
import { BoxingFormTracker, type BoxingDrill, type BoxingSnapshot, type BoxingStance } from "./boxing-form";
import type { V2Session } from "./types";
import { currentCameraEvidence, freshCameraFrame, MAX_CAMERA_EVIDENCE_MS, type CameraEvidence } from "./camera-evidence";

const BONES: [number, number][] = [
  [11, 12], [11, 13], [13, 15], [12, 14], [14, 16],
  [11, 23], [12, 24], [23, 24], [24, 26], [23, 25],
  [25, 27], [26, 28],
];
type Props = {
  session: V2Session;
  trackingKey: string;
  permitted: boolean;
  onObservation: (evidence: CameraEvidence | null) => void;
  onRepCapture: (evidence: CameraEvidence) => void;
  stance: BoxingStance;
  onRoundSummary?: (summary: string) => void;
};

export function V2TrainingCamera({ session, trackingKey, permitted, onObservation, onRepCapture, stance, onRoundSummary }: Props) {
  const cam = useCamera();
  const video = useRef<HTMLVideoElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const kickTracker = useRef<KickTracker | null>(null);
  const boxTracker = useRef<BoxingFormTracker | null>(null);
  const [kick, setKick] = useState<KickSnapshot | null>(null);
  const [box, setBox] = useState<BoxingSnapshot | null>(null);
  const previousPhase = useRef(session.phase);
  const lastFrame = useRef(0);
  const lastFrameAt = useRef<number | null>(null);
  const [evidence, setEvidence] = useState<CameraEvidence | null>(null);

  const exercise = session.workout.exercises[session.exerciseIndex];
  const motionKey = exercise?.motionKey ?? "";
  const kickKind: KickKind | null =
    motionKey === "frontKick" || motionKey === "roundKick" ? motionKey : null;
  const boxingKeys: BoxingDrill[] = [
    "boxingStance", "jab", "cross", "jabCross",
    "boxingCombination", "defensiveReset", "guardReset",
  ];
  const boxingDrill = boxingKeys.find((key) => key === motionKey) ?? null;
  // Stationary knee-chamber work needs its own dedicated tracking; do not
  // manufacture punch reps during it.
  const nonRepTechnique = new Set([
    "kneeChamber",
  ]);
  const pattern =
    kickKind || boxingDrill || nonRepTechnique.has(motionKey)
      ? null
      : patternFor(motionKey) ?? patternFor(exercise?.id);
  const supported = typeof window !== "undefined" && cameraSupported();
  const isOn = cam.status === "live" || cam.status === "loading" || cam.status === "starting";
  const live = cam.status === "live";
  const judge = live && cam.calibration.ready && !cam.calibrating;
  const activeWork = permitted && session.running && session.phase === "work";
  const tracking = judge && activeWork;
  const manual = session.mode === "manual";
  const visible = true;

  useEffect(() => {
    attachVideo(video.current);
    return () => {
      attachVideo(null);
      stopCamera();
      onObservation(null);
    };
  }, []);

  // Capture the observed portion of a round BEFORE the tracker resets.
  useEffect(() => {
    if (previousPhase.current === "work" &&
        (session.phase === "rest" || session.phase === "transition" ||
          session.phase === "complete") &&
        boxTracker.current) {
      onRoundSummary?.("Observed interval only. " + boxTracker.current.summary());
    }
    previousPhase.current = session.phase;
  }, [session.phase, session.setIndex, session.exerciseIndex, onRoundSummary]);

  useEffect(() => {
    kickTracker.current = tracking && kickKind ? new KickTracker(kickKind) : null;
    boxTracker.current = tracking && boxingDrill ? new BoxingFormTracker(boxingDrill, stance) : null;
    // Never process the frame rendered before this tracking interval.
    lastFrame.current = cam.poseFrameId;
    lastFrameAt.current = null;
    setKick(null);
    setBox(null);
    setEvidence(null);
    onObservation(null);
    if (cam.status === "live") setPattern(tracking ? pattern : null);
  }, [kickKind, boxingDrill, stance, pattern, cam.status, tracking, trackingKey, onObservation]);

  useEffect(() => {
    const c = canvas.current;
    const ctx = c?.getContext("2d");
    if (!c || !ctx) return;
    if (video.current?.videoWidth && video.current.videoHeight &&
        (c.width !== video.current.videoWidth || c.height !== video.current.videoHeight)) {
      c.width = video.current.videoWidth;
      c.height = video.current.videoHeight;
    }
    ctx.clearRect(0, 0, c.width, c.height);
    if (!cam.landmarks || !live) return;
    ctx.lineWidth = 3;
    ctx.strokeStyle = "rgba(94,231,243,.9)";
    for (const [a, b] of BONES) {
      const p = cam.landmarks[a];
      const q = cam.landmarks[b];
      if (!p || !q || Math.min(p.visibility ?? 1, q.visibility ?? 1) < 0.5) continue;
      ctx.beginPath();
      ctx.moveTo(p.x * c.width, p.y * c.height);
      ctx.lineTo(q.x * c.width, q.y * c.height);
      ctx.stroke();
    }
  }, [cam.landmarks, live]);

  useEffect(() => {
    if (!tracking || cam.poseFrameId <= lastFrame.current ||
        !freshCameraFrame(cameraFrameSnapshot(), performance.now())) return;
    lastFrame.current = cam.poseFrameId;
    if (lastFrameAt.current !== null && cam.poseFrameAt !== null &&
        cam.poseFrameAt - lastFrameAt.current > MAX_CAMERA_EVIDENCE_MS) {
      kickTracker.current = kickKind ? new KickTracker(kickKind) : null;
      boxTracker.current = boxingDrill ? new BoxingFormTracker(boxingDrill, stance) : null;
    }
    lastFrameAt.current = cam.poseFrameAt;
    let observed: CameraEvidence | null = null;
    const base = {key: trackingKey, frameId: cam.poseFrameId};
    if (kickTracker.current) {
      const result = kickTracker.current.update(cam.landmarks);
      setKick(result);
      if (result.confidence >= 0.65 && result.phase !== "waiting")
        observed = {...base, kind:"kicks", count:result.reps, confidence:result.confidence, cue:result.cue};
      else if (kickKind) kickTracker.current = new KickTracker(kickKind);
    } else if (boxTracker.current) {
      const result = boxTracker.current.update(cam.landmarks);
      setBox(result);
      if (result.confidence >= 0.65 && result.stance !== "unavailable")
        observed = {...base, kind:"punches", count:result.leadPunches + result.rearPunches, confidence:result.confidence, cue:result.cue};
      else if (boxingDrill) boxTracker.current = new BoxingFormTracker(boxingDrill, stance);
    } else if (pattern && cam.metrics?.pattern === pattern) {
      observed = {...base, kind:"reps", count:cam.metrics.reps, confidence:cam.metrics.confidence, cue:cam.metrics.cue};
    }
    setEvidence(observed);
    onObservation(observed);
  }, [cam.poseFrameId, cam.landmarks, cam.metrics, tracking, trackingKey, pattern, kickKind, boxingDrill, stance, onObservation]);

  const current = currentCameraEvidence(evidence, trackingKey, cameraFrameSnapshot(), activeWork, performance.now());
  const reps = current?.count ?? 0;
  const confidence = current?.confidence ?? 0;
  const canReport = current !== null;

  return (
    <div
      className={
        visible && isOn
            ? "relative mx-auto h-[180px] w-full max-w-[360px] overflow-hidden rounded-xl bg-black sm:h-[210px]"
            : "relative flex justify-center px-2 pb-2"
      }
      data-testid="v2-camera-tracker"
      data-camera-status={cam.status}
    >
      {/* The video stays mounted even while hidden: one shared MediaPipe stream. */}
      <video
        ref={video}
        muted
        playsInline
        autoPlay
        className={
          visible && isOn
            ? "absolute inset-0 h-full w-full -scale-x-100 object-contain"
            : "pointer-events-none absolute size-px opacity-0"
        }
      />
      <canvas
        ref={canvas}
        width={640}
        height={480}
        className={
          visible && isOn
            ? "pointer-events-none absolute inset-0 h-full w-full -scale-x-100 object-contain"
            : "pointer-events-none absolute size-px opacity-0"
        }
      />

      {visible && !isOn && (
        <div className={manual ? "py-2 text-center" : ""}>
          <div className={manual ? "max-w-sm text-center" : ""}>
            {manual && (
              <>
                <ScanEye className="mx-auto mb-3 size-9 text-cyan-300" />
                <p className="text-xl font-black">Coach-eye tracking</p>
                <p className="mt-2 text-sm text-white/60">
                  Stand where the camera can see your whole body. Your video stays on this device.
                </p>
              </>
            )}
            <button
              type="button"
              disabled={!supported}
              onClick={() => void startCamera(null)}
              className="mt-3 inline-flex min-h-11 items-center gap-2 rounded-xl bg-cyan-300 px-4 text-xs font-black uppercase text-black disabled:opacity-50"
            >
              <Camera className="size-4" />
              {cam.status === "denied" ? "Allow camera, then retry" : "Enable movement tracking"}
            </button>
            {cam.error && <p className="mt-2 text-xs text-amber-300">{cam.error}</p>}
          </div>
        </div>
      )}

      {visible && isOn && (
        <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/95 via-black/75 to-transparent px-2 pb-2 pt-6">
          <div className="flex items-center justify-between gap-2">
            <div className="min-w-0">
              <p className="truncate text-[11px] font-black uppercase text-cyan-200">
                {cam.calibrating ? "Camera setup" : canReport ? "Live tracking" : !activeWork ? "Tracking paused" : "Waiting for reliable view"}
              </p>
              <p className="text-[10px] leading-snug text-white/75">
                {cam.calibrating || !cam.calibration.ready
                  ? cam.calibration.prompt
                  : !activeWork
                    ? "Tracking begins during permitted active work."
                  : canReport
                    ? boxingDrill && box
                      ? `${box.leadPunches} observed lead · ${box.rearPunches} rear · ${box.combinations} 1–2 combos · ${box.stance}`
                      : `${reps} observed ${current?.kind ?? "movements"} · ${Math.round(confidence * 100)}% visibility`
                    : boxingDrill
                      ? "Show both hands and face to track your stance and complete punch returns"
                      : kickKind
                      ? "Kicks: full body required"
                      : pattern
                        ? "Move into frame"
                        : "Camera active; no reliable analyzer for this exercise"}
              </p>
            </div>
            <button
              type="button"
              onClick={stopCamera}
              className="grid size-9 shrink-0 place-items-center rounded-lg bg-black/60"
              aria-label="Stop movement tracking"
            >
              <CameraOff className="size-4" />
            </button>
          </div>
          {cam.calibrating && cam.calibration.ready && (
            <button
              type="button"
              onClick={() => setCalibrating(false)}
              className="mt-2 min-h-9 w-full rounded-lg bg-cyan-300 text-xs font-black text-black"
            >
              Start tracking
            </button>
          )}
          {canReport && current?.kind === "reps" && exercise?.category === "strength" && (
            <button
              type="button"
              onClick={() => {
                const confirmed = currentCameraEvidence(evidence, trackingKey, cameraFrameSnapshot(), activeWork, performance.now());
                if (confirmed?.kind === "reps") onRepCapture(confirmed);
              }}
              className="mt-2 min-h-9 w-full rounded-lg border border-cyan-300/50 bg-black/70 text-xs font-black text-cyan-200"
            >
              Use {reps} observed reps for this set
            </button>
          )}
          {kickKind && canReport && kick?.note && manual && (
            <p className="mt-2 text-[10px] text-amber-200">{kick.note}</p>
          )}
          {boxingDrill && canReport && current?.cue && (
            <p className="mt-1 text-[10px] leading-snug text-amber-200">{current.cue}</p>
          )}
          {boxingDrill && canReport && manual && box?.note && (
            <p className="mt-1 text-[10px] leading-snug text-white/60">{box.note}</p>
          )}
        </div>
      )}
      {visible && cam.status === "loading" && (
        <div className="absolute right-2 top-2 rounded-lg bg-black/70 px-2 py-1 text-[10px]">
          <RefreshCw className="mr-1 inline size-3 animate-spin" />
          Loading on-device tracker
        </div>
      )}
    </div>
  );
}
