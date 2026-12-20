import type { DirectPlay } from "./directPerformances";
import { songHistory } from "./historyPicks";
import type { SongRequest } from "./songRequest";
import type { checkSong } from "./playlistPrep";

export type Tempo = "queue" | "popular" | "familiar" | "slow" | "fast";
type Request = Pick<SongRequest, "id" | "bookId" | "songId" | "status" | "title" | "artist" | "doneAt" | "position" | "requestedAt" | "source">;
type Prep = Pick<ReturnType<typeof checkSong>, "issues" | "song">;

export function performanceGuide(rows: Request[], bookId: string, now: number, tempo: Tempo,
  getPrep: (id: string) => Prep | undefined, direct: DirectPlay[] = []) {
  const own = rows.filter(row => row.bookId === bookId);
  for (const { songId, time } of direct) {
    const song = getPrep(songId)?.song;
    if (!song || song.ownerId !== bookId || !Number.isFinite(time) || time > now || now - time >= 30*86400000) continue;
    const at = new Date(time).toISOString();
    own.push({id: "direct-" + time, songId, bookId, status: "done", source: "admin",
      requestedAt: at, doneAt: at, title: song.title, artist: song.artist, position: 0});
  }
  const byHistory = tempo === "popular" || tempo === "familiar";
  const history = byHistory ? songHistory(own, now).counts : undefined;
  const recent = own.flatMap(row => {
    if (row.status !== "done" || !row.doneAt) return [];
    const time = Date.parse(row.doneAt);
    return time <= now && now - time < 6 * 3600000 ? [{ row, time }] : [];
  }).sort((a,b) => a.time - b.time);
  const played = new Set(recent.map(({row}) => row.songId));
  const playing = new Set(own.filter(r => r.status === "playing").map(r => r.songId));
  const waiting = own.filter(r => r.status === "approved").sort((a,b) => a.position - b.position);
  const ready = waiting.flatMap((row, index) => {
    if (!row.songId || playing.has(row.songId)) return [];
    const prep = getPrep(row.songId);
    if (!prep || prep.song.ownerId !== bookId || prep.issues.length) return [];
    const bpm = prep.song.bpm;
    const known = bpm != null && bpm > 0;
    const hints = [prep.song.genre, ...prep.song.tags].map(t => t?.trim().toLowerCase());
    const slow = hints.some(t => t && ["잔잔한", "잔잔하게", "발라드", "ballad", "slow"].includes(t));
    const fast = hints.some(t => t && ["신나는", "신나게", "댄스", "dance", "fast"].includes(t));
    const hinted = tempo !== "queue" && !known && slow !== fast && (tempo === "slow" ? slow : fast);
    const counts = history?.get(row.songId);
    const score = (tempo === "popular" ? counts?.requests : counts?.completed) ?? 0;
    const matches = byHistory || tempo === "queue" || hinted || (known && (tempo === "slow" ? bpm <= 90 : bpm >= 120));
    return [{ id: row.id, order: index + 1, title: prep.song.title, artist: prep.song.artist,
      bpm, score, matches, hinted, repeat: played.has(row.songId) }];
  });
  const fresh = ready.filter(item => !item.repeat);
  const pool = fresh.length ? fresh : ready;
  const pick = byHistory ? [...pool].sort((a,b) => b.score - a.score)[0] : pool.find(item => item.matches && !item.hinted) ?? pool.find(item => item.matches) ?? pool[0];
  const setlist = recent.map(({row}, i) => `${i + 1}. ${row.title} · ${row.artist}`);
  return { pick, setlist, waiting: waiting.length };
}
