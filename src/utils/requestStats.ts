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

// Compare complete KST days. The two rankings deliberately use different clocks:
// audience demand by request date, performances by completion date.
export function weeklyReport(rows: StatRow[], direct: StatRow[], now: number) {
  const end = koreaDay(now) * day - kst;
  const start = end - 7 * day;
  const baseline = start - 7 * day;
  const requests = rows.slice(0, STATS_LIMIT);
  const audience = requests.filter(r => r.source !== "admin" && ["approved","playing","done"].includes(r.status));
  const weekly = audience.filter(r => {
    const time = Date.parse(r.requestedAt);
    return time >= start && time < end;
  });
  const previous = audience.filter(r => {
    const time = Date.parse(r.requestedAt);
    return time >= baseline && time < start;
  });
  const completed = [...requests,...direct].filter(r => {
    const time = r.doneAt ? Date.parse(r.doneAt) : NaN;
    return r.status === "done" && time >= start && time < end;
  });
  function leader(list: StatRow[]) {
    const counts = new Map<string, {title:string; artist:string; count:number}>();
    for (const row of list) {
      const key = row.songId ?? JSON.stringify([row.title,row.artist]);
      const entry = counts.get(key);
      if (entry) entry.count++;
      else counts.set(key, { title:row.title, artist:row.artist, count:1 });
    }
    const ranked = [...counts.values()].sort((a,b) => b.count - a.count || a.title.localeCompare(b.title,"ko"));
    if (!ranked.length) return null;
    return { ...ranked[0], ties: ranked.filter(r => r.count === ranked[0].count).length - 1 };
  }
  const date = (t: number) => new Date(t+kst).toISOString().slice(5,10).replace("-","/");
  // A new account or a capped response must not imply a jump from zero.
  const comparable = rows.length <= STATS_LIMIT && previous.length > 0 &&
    audience.some(r => Date.parse(r.requestedAt) < baseline + day);
  return {
    period: date(start) + " – " + date(end-day), total: weekly.length,
    previous: comparable ? previous.length : null,
    requested: leader(weekly), performed: leader(completed),
  };
}
