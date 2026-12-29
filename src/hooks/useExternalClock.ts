import type { YouTubePlayerState } from "./useYouTubePlayer";
import { useCallback, useEffect, useMemo, useState } from "react";
import { changeClock, positionAt, type Clock, type ClockAction } from "../utils/externalClock";

// Returning to the same song or leaving rehearsal must never restart a clock.
export function useExternalClock(track: string | undefined) {
  const session = useMemo(() => ({ track }), [track]);
  const [saved, setSaved] = useState<{ session: typeof session; clock: Clock | null; now: number }>();
  const clock = saved?.session === session ? saved.clock : null;
  const running = !!clock && clock.startedAt !== null;
  const change = (action: ClockAction) => {
    const now = performance.now();
    setSaved(prev => ({ session, now, clock: changeClock(prev?.session === session ? prev.clock : null, action, now) }));
  };
  useEffect(() => {
    if (!running) return;
    const tick = () => {
      const now = performance.now();
      setSaved(prev => prev?.session === session ? { ...prev, now } : prev);
    };
    const timer = window.setInterval(tick, 200);
    document.addEventListener("visibilitychange", tick);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", tick);
    };
  }, [session, running]);
  const getNow = useCallback(() => clock ? positionAt(clock, performance.now()) : undefined, [clock]);
  return {
    available: !!track, active: !!clock, running, change, getNow,
    elapsed: clock && saved ? positionAt(clock, saved.now) : 0,
    seek: clock?.seek ?? 0,
  };
}


// Keep the external clock out of the MR player and automatic performance history.
export function useLyricPlayback(player: YouTubePlayerState, track?: string) {
  const timer = useExternalClock(track);
  const phase = timer.running ? "playing" : timer.active ? "paused" : "idle";
  return {
    timer,
    currentTime: track ? timer.elapsed : player.currentTime,
    phase: track ? phase : player.phase,
    seekCount: track ? timer.seek : player.seekCount,
    getNow: track ? timer.getNow : player.getNow,
    getRate: track ? unitRate : player.getRate,
  };
}
const unitRate = () => 1;
