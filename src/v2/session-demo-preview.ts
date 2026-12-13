import manifest from "@/data/cinematic-preview-manifest.json";
import facePullReference from "@/data/face-pull-reference.json";
import type { V2Exercise } from "./types";

// Explicit general-exercise variants only. Never infer an injury-adapted
// movement from a name, replace a prescription, or promote candidate media.
const CANDIDATES: Readonly<Record<string, { motion: string; slug: string }>> = {
  "lat-pulldown": { motion: "latPulldown", slug: "lat-pull-down" },
  "wed-lat-pulldown": { motion: "latPulldown", slug: "lat-pull-down" },
  "seated-row": { motion: "seatedRow", slug: "seated-cable-row" },
  "back-squat": { motion: "backSquat", slug: "barbell-back-squat" },
  "leg-press": { motion: "legPress", slug: "leg-press" },
  "fri-leg-press": { motion: "legPress", slug: "leg-press" },
};

export function sessionDemoPreview(exercise?: V2Exercise) {
  if (!exercise) return undefined;
  if (exercise.id === "face-pull" && exercise.motionKey === "facePull" && exercise.equipment?.includes("rope attachment")) {
    return { ...facePullReference, url: "/media/exercise-reference/" + facePullReference.slug + ".mp4", reviewOnly: true as const, credit: facePullReference.credit, creditUrl: facePullReference.creditUrl };
  }
  const match = Object.prototype.hasOwnProperty.call(CANDIDATES, exercise.id)
    ? CANDIDATES[exercise.id] : undefined;
  if (!match || match.motion !== exercise.motionKey) return undefined;
  const item = manifest.items.find(entry => entry.slug === match.slug);
  return item ? { ...item, url: "/media/cinematic-preview/" + item.slug + ".mp4", reviewOnly: true as const, credit: undefined, creditUrl: undefined } : undefined;
}
