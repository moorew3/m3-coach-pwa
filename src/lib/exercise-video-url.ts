// Only application-owned public MP4 paths use the byte-range delivery route.
export function isExerciseVideoPath(path: string): boolean {
  if (path === "/media/qa/bandPullApart-review.mp4") return true;
  return /^\/media\/(?:(?:approved|recovered|cinematic-preview|exercise-reference)\/[A-Za-z0-9_-]+\.mp4|boxingFlow(?:3|60)\.mp4)$/.test(path);
}

export function seekableExerciseVideoUrl(url: string): string;
export function seekableExerciseVideoUrl(url: string | undefined): string | undefined;
export function seekableExerciseVideoUrl(url: string | undefined): string | undefined {
  return url && isExerciseVideoPath(url) ? "/api/public/exercise-video?path=" + encodeURIComponent(url) : url;
}
