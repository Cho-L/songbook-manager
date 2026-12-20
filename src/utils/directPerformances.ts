import type { Song } from "../types/song";
import type { StatRow } from "./requestStats";

export type DirectPlay = { songId: string; time: number };
export const directKey = (bookId: string) => "songbook:direct:v1:" + bookId;
const retention = 30 * 86400000;
export const historyChanged = "songbook:direct-changed";

export function readPlays(bookId: string, now = Date.now()): DirectPlay[] {
  try {
    const raw = JSON.parse(localStorage.getItem(directKey(bookId)) ?? "[]");
    if (!Array.isArray(raw)) return [];
    const plays = raw.filter(r => typeof r?.songId === "string" && Number.isSafeInteger(r.time) &&
      r.time <= now && now - r.time < retention).slice(-1000);
    if (plays.length !== raw.length) localStorage.setItem(directKey(bookId), JSON.stringify(plays));
    return plays;
  } catch { return []; }
}

export function autoRecordEnabled(bookId: string) {
  try { return localStorage.getItem(directKey(bookId) + ":off") !== "1"; }
  catch { return false; }
}

export function setAutoRecord(bookId: string, enabled: boolean) {
  if (enabled) localStorage.removeItem(directKey(bookId) + ":off");
  else localStorage.setItem(directKey(bookId) + ":off", "1");
  window.dispatchEvent(new Event(historyChanged));
}

export function savePlay(bookId: string, songId: string, now = Date.now()) {
  const plays = readPlays(bookId, now);
  if (plays.some(r => r.songId === songId && now - r.time < 60000)) return false;
  localStorage.setItem(directKey(bookId), JSON.stringify([...plays.slice(-999), { songId, time: now }]));
  window.dispatchEvent(new Event(historyChanged));
  return true;
}

export function removePlay(bookId: string, play: DirectPlay) {
  const next = readPlays(bookId).filter(r => r.songId !== play.songId || r.time !== play.time);
  localStorage.setItem(directKey(bookId), JSON.stringify(next));
  window.dispatchEvent(new Event(historyChanged));
}

// Direct completions only exist in memory when computing recommendations. Never submit a request.
export function directRows(plays: DirectPlay[], songs: Song[], bookId: string): StatRow[] {
  const byId = new Map(songs.filter(s => s.ownerId === bookId).map(s => [s.id, s]));
  return plays.flatMap(({songId, time}) => {
    const song = byId.get(songId);
    const at = new Date(time).toISOString();
    return song ? [{songId, title:song.title, artist:song.artist, source:"admin" as const,
      status:"done" as const, requestedAt:at, doneAt:at}] : [];
  });
}

// Keep the union of continuously played intervals. Seeking past a section or
// looping a short chorus must not count as playing the rest of the song.
export function playbackCoverage() {
  const ranges: [number,number][] = [];
  return {
    add(from: number, to: number, elapsed: number) {
      if (![from,to,elapsed].every(Number.isFinite) || from < 0 || to <= from ||
          elapsed <= 0 || to-from > elapsed + 0.35 || to-from < elapsed - 0.75) return;
      let start = from, end = to;
      for (let i = ranges.length - 1; i >= 0; i--) {
        const [a,b] = ranges[i];
        if (b < start || a > end) continue;
        start = Math.min(a,start);
        end = Math.max(b,end);
        ranges.splice(i,1);
      }
      ranges.push([start,end]);
    },
    finish(duration: number) {
      const seconds = ranges.reduce((sum,[a,b]) => sum + Math.max(0, Math.min(duration,b)-a),0);
      ranges.length = 0;
      return duration > 0 && seconds >= duration * 0.7;
    },
  };
}
