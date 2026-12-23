/**
 * Independent motion-quality hold, separate from identity approval.
 * A bilateral exercise must show both limbs working; an alternating exercise
 * must return to its starting position after each side and visibly complete
 * both sides. A unilateral prescription requires an explicit paired demo and
 * equal prescribed repetitions/time, unless the user's medical restriction
 * specifically requires an asymmetrical adaptation.
 *
 * These are reviewed defects in exact existing files, not a claim that every
 * other clip has passed a new balance audit. Never clear a hold based on file
 * availability, camera mirroring, or the identity of the demonstrator.
 */
export const MOVEMENT_CYCLE_HOLDS: Readonly<Record<string, { asset: string; sha: string; reason: string; sequence: string; equipment?: readonly string[] }>> = {
  stepAltCurl: {
    asset: "/media/recovered/stepAltCurl.mp4",
    sha: "3ee2fab1a140facdc02e9546ba1cacdb8fb5fe86",
    reason: "The clip repeats only the right-arm curl; the left-arm repetition is missing.",
    sequence: "Step up, curl right, lower the weight and step down; step up, curl left, lower the weight and step down. Repeat complete right/left pairs.",
  },
  reverseStepRow: {
    asset: "/media/recovered/reverseStepRow.mp4",
    sha: "91cd7a8b0166d708799ecfb5181d5c1e16aba688",
    reason: "The demonstration stays in the same stance and rows on one side without a complete reverse-step reset.",
    sequence: "A complete demonstration must show the prescribed step, row and reset on both sides with equal work.",
    equipment: ["cable machine", "single handle"],
  },
  bulgarianSplitSquat: {
    asset: "/media/recovered/bulgarianSplitSquat.mp4",
    sha: "41a2415b135f10842236b1b28c53655b717f9af5",
    reason: "Only one working leg is demonstrated; there is no change to the other leg.",
    sequence: "The full prescription is per side: demonstrate the complete set on one leg, then show the other leg for equal repetitions.",
    equipment: ["dumbbells", "stable bench"],
  },
  stepShoulderPress: {
    asset: "/media/recovered/stepShoulderPress.mp4",
    sha: "5db90f4e8d654e04f986a65b519ab5fb01a3b1b5",
    reason: "The overhead weights are cropped and a complete down/reset and alternating lead-leg cycle is not demonstrated.",
    sequence: "Show the entire step-up, balanced press, lower and step-down with each lead leg, returning to the starting position between cycles.",
  },
  cablePunch: {
    asset: "/media/recovered/cablePunch.mp4",
    sha: "99ec487a0f01fae2a15a6726487cfbb2d5672541",
    reason: "The original clip does not show both arms working against cable resistance. The mannequin-style replacement was rejected by the owner; it must not be released.",
    sequence: "Show a realistic athlete performing equal controlled resisted punches on each side, with visible cable attachment, grip, return and correctly positioned setup for each side.",
    equipment: ["cable machine", "single handle"],
  },
};

export function originalMovementCycleHold(motionKey?: string) {
  return motionKey && Object.prototype.hasOwnProperty.call(MOVEMENT_CYCLE_HOLDS, motionKey)
    ? MOVEMENT_CYCLE_HOLDS[motionKey] : undefined;
}

// Exact SHA-256 of rejected production masters. This is an additional gate,
// not a substitute for visual and licensing review of new or re-encoded bytes.
// Never promote a rejected candidate under another motion key or filename.
export const REJECTED_MOVEMENT_MASTERS = Object.freeze({
  "bf4a039ec321eadf7135c1013b39d066be25f81ee2e61471fb25759afa8dd13f": "Step curl: unequal arm work",
  "19079dec4a04dc1c69b8f48af0732cd72bf6f1c274923d6ac21fe9ee825daa5c": "Step curl: same lead leg",
  "e163f001de369476a1f40ecdee4324301aefa9f34754ecbb7da5152e67f57113": "Step curl: cropped curl/head",
  "c0df4bb7ffd946b753fec32d5f4616c3de4498ced22da84136f109e9f814261b": "Bulgarian split squat: mannequin",
  "01fdb339138e4005ac0e6673afb03be39f9c9aedb076eef36299711f73a8a144": "Reverse step row: mannequin and unverified transfer",
  "c2df795dacd9eb0524ad46d59e1896ed96ccea3b0b597fc63053adb8ee1fb8d7": "Cable punch: owner-rejected mannequin and unverified transfer",
});

export function isRejectedMovementMaster(sha256: string): boolean {
  return Object.prototype.hasOwnProperty.call(REJECTED_MOVEMENT_MASTERS, sha256.toLowerCase());
}

// Releasing a reviewed replacement never clears the quarantine of the original
// bytes, coach identity, rig, or unreviewed candidates for this motion key.
export const BALANCED_MOVEMENT_REPLACEMENTS: Readonly<Record<string, {
  url: string; sha: string; sha256: string; durationSeconds: number; pairs: number; note: string;
}>> = {
  stepShoulderPress: {
    url: "/media/recovered/stepShoulderPress-balanced-v1.mp4",
    sha: "31466e825f4cf1bf84247d883077af767bb92e53",
    sha256: "d6c483c2599d479387527c4b6e3f39acf57cbd95721ca51cd759724dfc9bcef7",
    durationSeconds: 14.375,
    pairs: 1,
    note: "Reviewed generated independent athlete: both weights stay at shoulders until both feet are planted, two full bilateral presses with alternating lead legs and full resets. Silent studio demonstration; not Flex identity or filmed footage.",
  },
  stepAltCurl: {
    url: "/media/recovered/stepAltCurl-balanced-v1.mp4",
    sha: "c2af91735ab10170a615d3a764c4ed2e1dfed1b1",
    sha256: "972e5c95890476ca73e4199b4dd287dc4c5d03dc2dbd362d07978c7139899111",
    durationSeconds: 14.375,
    pairs: 1,
    note: "Reviewed generated independent athlete: right lead and curl, both feet reset, left lead and curl, both feet reset. Silent studio demonstration; not Flex's identity or a filmed human recording.",
  },
};

export function balancedMovementReplacement(motionKey?: string) {
  const candidate = motionKey && Object.prototype.hasOwnProperty.call(BALANCED_MOVEMENT_REPLACEMENTS, motionKey)
    ? BALANCED_MOVEMENT_REPLACEMENTS[motionKey] : undefined;
  return candidate && !isRejectedMovementMaster(candidate.sha256) ? candidate : undefined;
}

export function movementCycleHold(motionKey?: string) {
  return balancedMovementReplacement(motionKey) ? undefined : originalMovementCycleHold(motionKey);
}

// Match a timed interval to a whole number of complete paired demo cycles.
// This plans media cadence only; neither a timer nor video verifies actual reps.
export function balancedMovementRate(motionKey?: string, seconds?: number) {
  const replacement = balancedMovementReplacement(motionKey);
  if (!replacement || !seconds || !Number.isFinite(seconds) || seconds <= 0) return undefined;
  const loops = Math.max(1, Math.round(seconds / replacement.durationSeconds));
  const rate = loops * replacement.durationSeconds / seconds;
  return rate >= 0.5 && rate <= 2 ? rate : undefined;
}
