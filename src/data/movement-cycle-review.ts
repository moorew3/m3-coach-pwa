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
export const MOVEMENT_CYCLE_HOLDS: Readonly<Record<string, { asset: string; sha: string; reason: string; sequence: string }>> = {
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
  },
  bulgarianSplitSquat: {
    asset: "/media/recovered/bulgarianSplitSquat.mp4",
    sha: "41a2415b135f10842236b1b28c53655b717f9af5",
    reason: "Only one working leg is demonstrated; there is no change to the other leg.",
    sequence: "The full prescription is per side: demonstrate the complete set on one leg, then show the other leg for equal repetitions.",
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
    reason: "One punch uses the cable, while the other appears unresisted; matching loaded work on both sides is not demonstrated.",
    sequence: "Demonstrate equal controlled resisted punches on each side with the cable transferred or positioned correctly between sides.",
  },
};

export function movementCycleHold(motionKey?: string) {
  return motionKey && Object.prototype.hasOwnProperty.call(MOVEMENT_CYCLE_HOLDS, motionKey)
    ? MOVEMENT_CYCLE_HOLDS[motionKey] : undefined;
}
