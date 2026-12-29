// Use elapsed monotonic time so background tab throttling does not accumulate drift.
export type Clock = { position: number; startedAt: number | null; seek: number };
export type ClockAction = "toggle" | "reset" | -1 | 1;

export function positionAt(clock: Clock, now: number) {
  return clock.position + (clock.startedAt === null ? 0 : Math.max(0, now - clock.startedAt) / 1000);
}

export function changeClock(clock: Clock | null, action: ClockAction, now: number): Clock | null {
  if (action === "reset") return null;
  if (!clock) return action === "toggle" ? { position: 0, startedAt: now, seek: 0 } : null;
  const position = positionAt(clock, now);
  if (action === "toggle") {
    return { position, startedAt: clock.startedAt === null ? now : null, seek: clock.seek };
  }
  return {
    position: Math.max(0, position + action),
    startedAt: clock.startedAt === null ? null : now,
    seek: clock.seek + 1,
  };
}
