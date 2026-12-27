// Transient, device-local evidence only. No storage, network or frame bytes.
export type CameraEvidence = {
  key: string;
  frameId: number;
  kind: "reps" | "punches" | "kicks";
  confidence: number;
  count: number;
  cue: string | null;
};
export type CameraFrame = {
  frameId: number;
  frameAt: number | null;
  live: boolean;
  calibrated: boolean;
};
export const MAX_CAMERA_EVIDENCE_MS = 1200;
export function freshCameraFrame(frame: CameraFrame, now: number): boolean {
  return frame.live && frame.calibrated && frame.frameId > 0 &&
    frame.frameAt !== null && Number.isFinite(now) &&
    now >= frame.frameAt && now - frame.frameAt <= MAX_CAMERA_EVIDENCE_MS;
}
export function currentCameraEvidence(
  evidence: CameraEvidence | null, key: string,
  frame: CameraFrame, permittedWork: boolean, now: number,
): CameraEvidence | null {
  if (!permittedWork || !evidence || evidence.key !== key ||
      evidence.frameId !== frame.frameId || !freshCameraFrame(frame, now) ||
      !Number.isFinite(evidence.confidence) || evidence.confidence < 0.65 ||
      evidence.confidence > 1 || !Number.isSafeInteger(evidence.count) || evidence.count < 0)
    return null;
  return evidence;
}
