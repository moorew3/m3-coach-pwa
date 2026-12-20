/**
 * Compatibility surface for the existing recognition shell. The owner has not
 * approved any installed/system voice. Arbitrary replies are text-only; the
 * existing recorded Marcus player is the only audible V2 coaching path.
 */
export type ReplyPlayback = "started" | "unavailable" | "failed" | "cancelled";
export function subscribeCoachReplySpeech(_listener: () => void) { return () => {}; }
export function coachReplySpeaking() { return false; }
export function coachReplySpeechActive() { return false; }
export function canSpeakCoachReply() { return false; }
export function stopCoachReply() { /* No synthetic speech is started here. */ }
export function speakCoachReplyWhenReady(_text: string, _localOnly = true): Promise<ReplyPlayback> {
  return Promise.resolve("unavailable");
}
export function speakCoachReply(_text: string, _localOnly = true): boolean { return false; }
