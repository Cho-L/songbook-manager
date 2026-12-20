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

// Use the same KST day boundary as the performance report, with a six-hour
// buffer across midnight for streams that run late.
export function smartPicks(songs: Song[], bookId: string, rows: HistoryRow[], now: number) {
  const midnight = Math.floor((now + 9 * 3600000) / day) * day - 9 * 3600000;
  const blocked = new Set(rows.filter(row => {
    if (row.status === "approved" || row.status === "playing") return true;
    const done = row.doneAt ? Date.parse(row.doneAt) : NaN;
    return row.status === "done" && done <= now && (done >= midnight || now - done < 6 * 3600000);
  }).map(row => row.songId));

  const candidates = historyPicks(songs, bookId, rows, now, "popular")
    .filter(p => !blocked.has(p.song.id));
  type Candidate = typeof candidates[number];
  const popular = candidates.filter(p => p.requests > 0);
  const revisit = candidates.filter(p => p.days !== null && p.days >= 7)
    .sort((a,b) => b.requests - a.requests || (b.days ?? 0) - (a.days ?? 0));
  const fresh = candidates.filter(p => p.completed === 0);
  const seen = new Set<string>();
  const result: (Candidate & { reason: string })[] = [];
  // Each alternative page consumes the next unused pick in each category.
  function lane(list: Candidate[], label: (p: Candidate) => string) {
    let i = 0;
    return () => {
      while (i < list.length) {
        const p = list[i++];
        if (seen.has(p.song.id)) continue;
        seen.add(p.song.id);
        result.push({ ...p, reason: label(p) });
        return true;
      }
      return false;
    };
  }
  const request = lane(popular, p => `시청자 신청 ${p.requests}건`);
  const comeback = lane(revisit, p => `마지막 완료 ${p.days}일 전${p.requests ? " · 신청 " + p.requests + "건" : ""}`);
  const noHistory = candidates.every(p => !p.requests && !p.completed);
  const discoveryReason = noHistory ? "노래책에서 랜덤 추천" : "최근 완료 기록 없음";
  const discovery = lane(fresh, () => discoveryReason);
  const fill = lane(candidates, p => p.requests ? `시청자 신청 ${p.requests}건` : p.completed ? `최근 완료 ${p.completed}회` : discoveryReason);
  while (seen.size < candidates.length) {
    const start = result.length;
    request();
    comeback();
    discovery();
    while (result.length < start + 3 && fill()) { /* fill short pages */ }
    if (result.length === start) break;
  }
  return result;
}
