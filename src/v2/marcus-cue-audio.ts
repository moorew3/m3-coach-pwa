import { playRecordedCoachAudio, preloadRecordedCoachAudio, stopRecordedCoachAudio } from "./recorded-coach-player";
import { MARCUS_GENERAL_RECORDINGS } from "./marcus-trainer-recordings";

/** The active Flex introduction uses the exact approved trainer recording.
 * The historical intro.wav/cues.wav pack has no active callers and is retained
 * by the build recovery and explicit assets:restore-legacy-marcus archival
 * command. Do not preload that retired pack at runtime. */
export type MarcusCue = "intro";
const INTRO_URL = MARCUS_GENERAL_RECORDINGS.intro.url;

export function preloadMarcusAudio() {
  preloadRecordedCoachAudio(INTRO_URL);
}

export function stopMarcusCue() {
  stopRecordedCoachAudio("marcus");
}

export function playMarcusCue(cue: MarcusCue, waitForEnd = false): Promise<boolean> {
  // Refuse unsupported legacy cue requests; never substitute another voice.
  if (cue !== "intro") return Promise.resolve(false);
  return playRecordedCoachAudio(INTRO_URL, "marcus", undefined, waitForEnd);
}
