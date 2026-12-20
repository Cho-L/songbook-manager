import type { PublicQueueItem } from "./songRequest";

export type WheelSong = { key: string; title: string; artist: string };

function keyOf(song: PublicQueueItem) {
  return song.songId || JSON.stringify([song.title.trim(), song.artist.trim()]);
}

export function wheelSongs(rows: PublicQueueItem[], excluded: readonly string[]): WheelSong[] {
  const seen = new Set(excluded);
  for (const row of rows) if (row.status === "playing") seen.add(keyOf(row));
  const result: WheelSong[] = [];
  for (const row of rows) {
    const key = keyOf(row);
    if (row.status !== "approved" || !row.title.trim() || seen.has(key)) continue;
    seen.add(key);
    result.push({key, title:row.title, artist:row.artist});
  }
  return result;
}

// Drop the incomplete last bucket so each segment has the same probability.
export function drawIndex(count: number, sample = () => crypto.getRandomValues(new Uint32Array(1))[0]) {
  const range = 2 ** 32;
  if (!Number.isInteger(count) || count < 1 || count > range) throw new RangeError("Invalid candidate count");
  let n: number;
  do { n = sample(); } while (n >= range - range % count);
  return n % count;
}

export function landingAngle(index: number, count: number) {
  return 360 * 5 - (index + 0.5) * 360 / count;
}
