import type { SongRequest, RequestSource } from "./songRequest";

export type StatRow = Pick<SongRequest, "songId" | "title" | "artist" | "source" | "status" | "requestedAt"> & { doneAt?: string | null };
export const STATS_LIMIT = 500;
const day = 86400000;
const kst = 9 * 3600000;
const koreaDay = (time: number) => Math.floor((time + kst) / day);

export function requestStats(rows: StatRow[], days: 7 | 30, now: number) {
  const first = koreaDay(now) - days + 1;
  const daily = Array.from({length: days}, (_, i) => {
    const date = new Date((first + i) * day);
    return { date: (date.getUTCMonth() + 1) + "/" + date.getUTCDate(), count: 0 };
  });
  const channels: Record<RequestSource, number> = { web: 0, soop: 0, chzzk: 0, admin: 0 };
  const songs = new Map<string, { title: string; artist: string; count: number }>();
  let total = 0, done = 0, waiting = 0;
  for (const row of rows) {
    const time = Date.parse(row.requestedAt);
    const bucket = daily[koreaDay(time) - first];
    if (!bucket || time > now) continue;
    bucket.count++;
    total++;
    channels[row.source]++;
    if (row.status === "done") done++;
    if (row.status === "approved" || row.status === "pending" || row.status === "playing") waiting++;
    const key = row.songId ?? JSON.stringify([row.title, row.artist]);
    const song = songs.get(key);
    if (song) song.count++;
    else songs.set(key, { title: row.title, artist: row.artist, count: 1 });
  }
  const top = [...songs.values()].sort((a,b) => b.count - a.count || a.title.localeCompare(b.title, "ko")).slice(0, 3);
  return { total, done, waiting, unique: songs.size, top, daily, channels };
}
