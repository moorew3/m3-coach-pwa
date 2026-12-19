/**
 * COACH MOTION — direct playback of verified coach clips.
 * ------------------------------------------------------------------
 * Keep this intentionally simple and reliable on phone browsers:
 * one visible muted/inline video for the approved clip plus one hidden preload
 * for the next approved clip. Never substitute a still image for motion.
 */
import { useEffect, useRef, useState } from "react";
import { MotionProgressGate } from "../v2/motion-progress-gate";

export function CoachMotion({
  url,
  mirrored = false,
  playing = true,
  rate = 1,
  preloadUrl,
  cycleKey,
  stableFraming = false,
  className = "",
  label,
  onLayerChange,
  onPlaybackState,
}: {
  url: string;
  /** Compatibility with legacy callers; playback never substitutes a portrait. */
  poster?: string;
  mirrored?: boolean;
  playing?: boolean;
  /** Playback speed so the coach's cadence matches the movement's target tempo. */
  rate?: number;
  /** Next movement's clip — fetched quietly so the transition is instant. */
  preloadUrl?: string;
  /** Set/exercise identity: reset at a NEW round, not on manual pause/resume. */
  cycleKey?: string;
  /** Keep the full machine/body in frame. */
  stableFraming?: boolean;
  className?: string;
  label?: string;
  /** Compatibility/test hook. Direct playback always uses layer 0. */
  onLayerChange?: (layer: 0 | 1, reason: "loop" | "transition") => void;
  /** Reports actual moving playback, not just an attempted autoplay. */
  onPlaybackState?: (playing: boolean) => void;
}) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const previousCycle = useRef(cycleKey);
  const [failed, setFailed] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const [isPlaying, setIsPlaying] = useState(false);
  const [retryAttempt, setRetryAttempt] = useState(0);
  const callbackRef = useRef(onLayerChange);
  callbackRef.current = onLayerChange;
  const monitorPlayback = Boolean(onPlaybackState);
  const playbackCallback = useRef(onPlaybackState);
  playbackCallback.current = onPlaybackState;
  useEffect(() => {
    const notify = playbackCallback.current;
    notify?.(Boolean(playing && loaded && isPlaying && !failed));
    return () => notify?.(false);
  }, [playing, loaded, isPlaying, failed, url, cycleKey]);

  useEffect(() => {
    setFailed(false);
    setLoaded(false);
    setIsPlaying(false);
  }, [url]);

  useEffect(() => {
    if (!cycleKey || previousCycle.current === cycleKey) return;
    previousCycle.current = cycleKey;
    const video = videoRef.current;
    if (!video) return;
    try { video.currentTime = 0; } catch { /* wait for loaded metadata */ }
  }, [cycleKey, url]);

  useEffect(() => {
    const video = videoRef.current;
    if (!video || failed) return;
    video.playbackRate = Math.max(0.5, Math.min(2, rate || 1));

    if (!playing) {
      video.pause();
      setIsPlaying(false);
      return;
    }

    // A blocked autoplay attempt in the READY screen must never leave the
    // movement frozen after the user presses Start. Retry from the actual
    // running state and again after metadata/canplay settles.
    let cancelled = false;
    const tryPlay = () => {
      if (cancelled || !videoRef.current || !playing) return;
      void videoRef.current.play().catch(() => undefined);
    };

    tryPlay();
    const shortRetry = window.setTimeout(tryPlay, 120);
    const settleRetry = window.setTimeout(tryPlay, 600);
    // In follow-along mode, verify actual timeline progression. A looping
    // video can fire waiting/stalled without a new playing event; relying on
    // those events alone freezes the workout at the first clip boundary.
    const progress = new MotionProgressGate();
    let nextPlayAttempt = 0;
    const watchdog = monitorPlayback ? window.setInterval(() => {
      const current = videoRef.current;
      if (!current) return;
      setIsPlaying(progress.sample(current, !document.hidden));
      if (!document.hidden && current.paused && current.readyState >= 2 &&
          performance.now() >= nextPlayAttempt) {
        nextPlayAttempt = performance.now() + 750;
        tryPlay();
      }
    }, 200) : undefined;
    const onVisible = () => {
      if (monitorPlayback && document.hidden) setIsPlaying(false);
      if (!document.hidden) tryPlay();
    };
    document.addEventListener("visibilitychange", onVisible);

    return () => {
      cancelled = true;
      window.clearTimeout(shortRetry);
      window.clearTimeout(settleRetry);
      if (watchdog !== undefined) window.clearInterval(watchdog);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [playing, rate, url, failed, loaded, monitorPlayback]);

  return (
    <div
      className={`${className.split(/\s+/).includes("absolute") ? "absolute" : "relative"} overflow-hidden bg-black ${className}`}
      data-testid="coach-motion"
      data-failed={failed ? "true" : "false"}
      data-url={url}
      data-playing={isPlaying ? "true" : "false"}
      data-shown-url={loaded && !failed ? url : ""}
      data-motion-only="true"
      aria-label={label ?? "Coach demonstration"}
      role="img"
    >
      <div className="absolute inset-0" style={mirrored ? { transform: "scaleX(-1)" } : undefined}>
          <video
            key={`${url}:${retryAttempt}`}
            ref={videoRef}
            src={url}
            muted
            playsInline
            autoPlay={playing}
            loop
            controls={false}
            disablePictureInPicture
            preload="auto"
            data-layer="0"
            data-active="true"
            onLoadedMetadata={(event) => {
              if (playing) void event.currentTarget.play().catch(() => undefined);
            }}
            onCanPlay={(event) => {
              setLoaded(true);
              if (playing) void event.currentTarget.play().catch(() => undefined);
            }}
            onLoadedData={(event) => {
              setLoaded(true);
              callbackRef.current?.(0, "transition");
              if (playing) void event.currentTarget.play().catch(() => undefined);
            }}
            onPlaying={() => { if (!monitorPlayback) setIsPlaying(true); }}
            onPause={() => setIsPlaying(false)}
            onWaiting={() => setIsPlaying(false)}
            onStalled={() => { if (!monitorPlayback) setIsPlaying(false); }}
            onEnded={() => setIsPlaying(false)}
            onError={() => {
              setFailed(true);
              setLoaded(false);
              setIsPlaying(false);
            }}
            className={`absolute inset-0 h-full w-full object-contain object-center transition-opacity duration-200 ${loaded ? "opacity-100" : "opacity-0"}`}
            style={{ backfaceVisibility: "hidden", WebkitBackfaceVisibility: "hidden" }}
            aria-hidden="true"
          />
      </div>

      {failed && (
        <div role="alert" className="absolute inset-0 z-10 flex flex-col items-center justify-center gap-3 bg-black/90 p-4 text-center text-sm text-white">
          <p>The movement video could not load.</p>
          <button
            type="button"
            className="min-h-11 rounded-xl bg-cyan-300 px-4 font-bold text-black"
            onClick={() => {
              setFailed(false);
              setLoaded(false);
              setIsPlaying(false);
              setRetryAttempt((attempt) => attempt + 1);
            }}
          >
            Retry movement video
          </button>
        </div>
      )}

      {preloadUrl && preloadUrl !== url && (
        <video
          src={preloadUrl}
          muted
          playsInline
          preload="auto"
          data-testid="coach-preload"
          className="pointer-events-none absolute size-px opacity-0"
          aria-hidden
        />
      )}
    </div>
  );
}
