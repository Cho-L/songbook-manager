export interface ConcertRecovery {
  id: string;
  playlistId: string;
  requestId: string;
  songId: string;
  nextSongId: string | null;
  recordedAt: number;
}

export function concertRecoveryPrefix(bookId: string) {
  return `songbook:concert-recovery:${bookId}:`;
}

export function readConcertRecovery(bookId: string, id?: string): ConcertRecovery | null {
  try {
    const prefix = concertRecoveryPrefix(bookId);
    const keys = id ? [prefix + id] : Object.keys(localStorage).filter((key) => key.startsWith(prefix));
    let latest: ConcertRecovery | null = null;
    for (const key of keys) {
      let item;
      try { item = JSON.parse(localStorage.getItem(key) ?? "null"); }
      catch { continue; }
      if (item && typeof item.id === "string" && key === prefix + item.id && typeof item.playlistId === "string"
        && typeof item.requestId === "string" && typeof item.songId === "string" && Number.isFinite(item.recordedAt)
        && (item.nextSongId === null || typeof item.nextSongId === "string")
        && (!latest || item.recordedAt > latest.recordedAt)) latest = item;
    }
    return latest;
  } catch {
    // A missing or invalid record does not prevent normal playback.
  }
  return null;
}

/** Record the pending handoff before sending the request status change. */
export function recordConcertRecovery(bookId: string, data: Omit<ConcertRecovery, "id" | "recordedAt">) {
  try {
    const item = { ...data, id: crypto.randomUUID(), recordedAt: performance.timeOrigin + performance.now() };
    localStorage.setItem(concertRecoveryPrefix(bookId) + item.id, JSON.stringify(item));
    return item.id;
  } catch {
    return null;
  }
}

export function clearConcertRecovery(bookId: string, id: string | null | undefined) {
  if (!id) return;
  try {
    localStorage.removeItem(concertRecoveryPrefix(bookId) + id);
  } catch {
    // Queue changes have already been saved and do not depend on local cleanup.
  }
}
