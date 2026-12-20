import type { Song } from "../types/song";
import type { SongRequest } from "./songRequest";

type HistoryRow = Pick<SongRequest, "songId" | "status" | "source" | "requestedAt"> & { doneAt?: string | null };
export type PickMode = "popular" | "familiar" | "rediscover" | "random";
const day = 86400000;

export function songHistory(rows: HistoryRow[], now: number) {
  const counts = new Map<string, { requests: number; completed: number; last: number }>();
  const playing = new Set<string>();
  for (const row of rows) {
    const id = row.songId;
    if (!id) continue;
    if (row.status === "playing") playing.add(id);
    if (!["approved","playing","done"].includes(row.status)) continue;
    const requested = Date.parse(row.requestedAt);
    if (!(requested <= now && now - requested < 30 * day)) continue;
    const count = counts.get(id) ?? { requests: 0, completed: 0, last: 0 };
    if (row.source !== "admin") count.requests++;
    const done = row.doneAt ? Date.parse(row.doneAt) : NaN;
    if (row.status === "done" && done >= requested && done <= now) {
      count.completed++;
      count.last = Math.max(count.last, done);
    }
    counts.set(id, count);
  }
  return { counts, playing };
}

// Keep the shuffled order for ties, including new books with no request history.
export function historyPicks(songs: Song[], bookId: string, rows: HistoryRow[], now: number, mode: PickMode) {
  const { counts, playing } = songHistory(rows, now);
  return songs.filter(song => song.ownerId === bookId && !playing.has(song.id)).map(song => {
    const { requests, completed, last } = counts.get(song.id) ?? { requests: 0, completed: 0, last: 0 };
    const repeat = last > 0 && now - last < 6 * 3600000;
    const score = mode === "popular" ? requests : mode === "familiar" ? completed :
      mode === "rediscover" ? -last : 0;
    return { song, requests, completed, days: last ? Math.floor((now - last)/day) : null, repeat, score };
  }).sort((a,b) => Number(a.repeat) - Number(b.repeat) || b.score - a.score);
}

export function shuffleSongs(songs: Song[]) {
  const result = [...songs];
  for (let i = result.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [result[i], result[j]] = [result[j], result[i]];
  }
  return result;
}
