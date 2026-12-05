export interface ConcertRecovery {
  id: string;
  playlistId: string;
  requestId: string;
  songId: string;
  nextSongId: string | null;
}

export function concertRecoveryKey(bookId: string) {
  return `songbook:concert-recovery:${bookId}`;
}

export function readConcertRecovery(bookId: string): ConcertRecovery | null {
  try {
    const item = JSON.parse(localStorage.getItem(concertRecoveryKey(bookId)) ?? "null");
    if (item && typeof item.id === "string" && typeof item.playlistId === "string"
      && typeof item.requestId === "string" && typeof item.songId === "string"
      && (item.nextSongId === null || typeof item.nextSongId === "string")) return item;
  } catch {
    // A missing or invalid record does not prevent normal playback.
  }
  return null;
}

/** Record the pending handoff before sending the request status change. */
export function recordConcertRecovery(bookId: string, data: Omit<ConcertRecovery, "id">) {
  try {
    const previous = readConcertRecovery(bookId);
    const item = { ...data, id: crypto.randomUUID() };
    localStorage.setItem(concertRecoveryKey(bookId), JSON.stringify(item));
    return { id: item.id, previous };
  } catch {
    return null;
  }
}

export function clearConcertRecovery(bookId: string, id: string | null | undefined, restore?: ConcertRecovery | null) {
  if (!id) return;
  try {
    if (readConcertRecovery(bookId)?.id !== id) return;
    if (restore) localStorage.setItem(concertRecoveryKey(bookId), JSON.stringify(restore));
    else localStorage.removeItem(concertRecoveryKey(bookId));
  } catch {
    // Queue changes have already been saved and do not depend on local cleanup.
  }
}
