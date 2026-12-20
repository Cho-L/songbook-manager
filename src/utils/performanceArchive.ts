import type { DirectPlay } from "./directPerformances";

export const dayMs = 86400000;
export const archiveLimit = 5000;
export function periodStart(now: number, days: number) {
  const korea = 9 * 3600000;
  return Math.floor((now + korea) / dayMs) * dayMs - korea - (days - 1) * dayMs;
}

// Offline retries and simultaneous devices can differ slightly in completion time.
// Prefer the server timestamp so that deleting a merged entry addresses the correct row.
export function localOnly(local: DirectPlay[], cloud: DirectPlay[]) {
  const times = new Map<string, number[]>();
  for (const p of cloud) {
    const list = times.get(p.songId) ?? [];
    list.push(p.time);
    times.set(p.songId,list);
  }
  return local.filter(p => !times.get(p.songId)?.some(t => Math.abs(t-p.time)<60000));
}

export function mergePlays(local: DirectPlay[], cloud: DirectPlay[]) {
  return [...cloud,...localOnly(local,cloud)]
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

// A zero before the first observed completion cannot establish a baseline.
export function trendDelta(plays: DirectPlay[], now: number, truncated: boolean) {
  if (truncated || !plays.some(p => p.time < periodStart(now,59))) return null;
  const groups = performanceTrend(plays, now);
  return groups[2].count - groups[1].count;
}
