import type { DirectPlay } from "./directPerformances";

export const dayMs = 86400000;
export const archiveLimit = 5000;
export function periodStart(now: number, days: number) {
  const korea = 9 * 3600000;
  return Math.floor((now + korea) / dayMs) * dayMs - korea - (days - 1) * dayMs;
}

// Offline retries and simultaneous devices can differ slightly in completion time.
// Prefer the server timestamp so that deleting a merged entry addresses the correct row.
export function mergePlays(local: DirectPlay[], cloud: DirectPlay[]) {
  const times = new Map<string, number[]>();
  for (const p of cloud) {
    const list = times.get(p.songId) ?? [];
    list.push(p.time);
    times.set(p.songId,list);
  }
  return [...cloud,...local.filter(p => !times.get(p.songId)?.some(t => Math.abs(t-p.time)<60000))]
    .sort((a,b) => a.time - b.time);
}

export function performanceTrend(plays: DirectPlay[], now: number) {
  const start = periodStart(now,90);
  const groups = Array.from({length:3},() => ({count:0, songs:new Set<string>(), days:new Set<number>()}));
  for (const play of plays) {
    const day = Math.floor((play.time-start)/dayMs);
    const group = groups[Math.floor(day/30)];
    if (!group || play.time > now) continue;
    group.count++;
    group.songs.add(play.songId);
    group.days.add(day);
  }
  return groups.map(g => ({count:g.count, unique:g.songs.size, days:g.days.size}));
}
