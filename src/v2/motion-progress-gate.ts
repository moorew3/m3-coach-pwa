/** Sample the media timeline, not the browser's unreliable play/stalled events.
 *  A real loop wrap counts; intentional seek, hidden tab, pause and frozen
 *  playback do not. No healing by advancing the workout clock itself. */
export class MotionProgressGate {
  private previous: number | null = null;
  sample(media: {
    currentTime: number; duration: number; readyState: number;
    paused: boolean; seeking: boolean; loop: boolean; ended: boolean;
  }, visible: boolean): boolean {
    if (!visible || media.paused || media.seeking || media.ended ||
        media.readyState < 2 || !Number.isFinite(media.currentTime)) {
      this.previous = null;
      return false;
    }
    const previous = this.previous;
    this.previous = media.currentTime;
    if (previous === null) return false;
    const difference = media.currentTime - previous;
    if (difference > 0.025 && difference <= 2) return true;
    // Short approved clips loop automatically. Do not mistake an arbitrary
    // backwards seek for a natural end-to-start wrap.
    return media.loop && Number.isFinite(media.duration) &&
      media.duration > 0 && difference < -0.025 &&
      previous >= Math.max(0, media.duration - 1) &&
      media.currentTime <= Math.min(1, media.duration) &&
      media.duration - previous + media.currentTime > 0.025;
  }
}
