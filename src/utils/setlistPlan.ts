import type { Song } from "../types/song";
import { songHistory } from "./historyPicks";

/** 1 편한 곡, 2 보통, 3 힘든 곡(고음 등) */
export type Strain = 1 | 2 | 3;
export type VoiceCondition = "good" | "normal" | "tired";
export type StrainMap = Record<string, Strain>;

type HistoryRows = Parameters<typeof songHistory>[0];
const day = 86400000;
export const REST_DAYS = 7;
/** 힘든 곡을 부른 뒤 최소 두 곡은 다른 곡을 부른다. */
const HARD_STEP = 3;
const HARD_SHARE: Record<VoiceCondition, number> = { good: 0.35, normal: 0.2, tired: 0 };

export interface PlannedSong {
  song: Song;
  strain: Strain;
  /** 난이도도 직접 표시한 값도 없어서 '보통'으로 본 곡 */
  guessed: boolean;
  /** 최근 REST_DAYS일 안에 불렀지만 곡이 모자라 다시 넣은 곡 */
  recent: boolean;
  requests: number;
}

export interface SetlistPlan {
  items: PlannedSong[];
  target: number;
  /** 짤 때 곡이 모자랐는지. 직접 뺀 곡은 세지 않는다. */
  short: boolean;
  /** 목 상태 때문에 뺀 힘든 곡 수 */
  skippedHard: number;
}

export const strainKey = (bookId: string) => `songbook:strain:v1:${bookId}`;

export function readStrains(bookId: string): StrainMap {
  try {
    const raw: unknown = JSON.parse(localStorage.getItem(strainKey(bookId)) ?? "{}");
    if (!raw || typeof raw !== "object" || Array.isArray(raw)) return {};
    return Object.fromEntries(Object.entries(raw).filter(([, v]) => v === 1 || v === 2 || v === 3)) as StrainMap;
  } catch { return {}; }
}

export function saveStrain(bookId: string, songId: string, strain: Strain): StrainMap {
  const next = { ...readStrains(bookId), [songId]: strain };
  localStorage.setItem(strainKey(bookId), JSON.stringify(next));
  return next;
}

export function songStrain(song: Song, strains: StrainMap): { strain: Strain; guessed: boolean } {
  const marked = Object.hasOwn(strains, song.id) ? strains[song.id] : undefined;
  if (marked) return { strain: marked, guessed: false };
  if (!song.difficulty) return { strain: 2, guessed: true };
  return { strain: song.difficulty >= 4 ? 3 : song.difficulty === 3 ? 2 : 1, guessed: false };
}

export function planCandidates(songs: Song[], bookId: string, rows: HistoryRows, strains: StrainMap, now: number): PlannedSong[] {
  const { counts, playing } = songHistory(rows, now);
  const waiting = new Set(rows.filter(r => r.status === "approved").map(r => r.songId));
  return songs.filter(s => s.ownerId === bookId && !playing.has(s.id) && !waiting.has(s.id)).map(song => {
    const count = counts.get(song.id);
    return {
      song, ...songStrain(song, strains), requests: count?.requests ?? 0,
      recent: Boolean(count?.last && now - count.last < REST_DAYS * day),
    };
  });
}

/** 쉬었던 곡과 신청이 많은 곡을 앞세우되, 다시 짤 때마다 달라지도록 섞는다. */
function rank(list: PlannedSong[], random: () => number) {
  return list.map(item => ({ item, score: Math.min(item.requests, 3) + random() * 3 - (item.recent ? 100 : 0) }))
    .sort((a, b) => b.score - a.score).map(x => x.item);
}

/** 앞 곡과 가수가 겹치지 않는 곡을 먼저 꺼낸다. */
function takeNext(pool: PlannedSong[], previous: PlannedSong | undefined) {
  const artist = previous?.song.artist.trim().toLowerCase();
  const index = pool.findIndex(item => item.song.artist.trim().toLowerCase() !== artist);
  return pool.splice(Math.max(0, index), 1)[0];
}

export function planSetlist(candidates: PlannedSong[], options: {
  condition: VoiceCondition; minutes: number; minutesPerSong: number; random?: () => number;
}): SetlistPlan {
  const { condition, minutes, minutesPerSong, random = Math.random } = options;
  const target = Math.max(1, Math.floor(minutes / minutesPerSong));
  const ranked = rank(candidates, random);
  const by = (strain: Strain) => ranked.filter(item => item.strain === strain);
  const hard = by(3), medium = by(2), easy = by(1);

  // 목이 안 좋으면 편한 곡부터 채우고, 모자라도 힘든 곡으로 메우지 않는다.
  const soft = condition === "tired" ? [...easy, ...medium] : rank([...easy, ...medium], random);
  // 첫 두 곡은 목을 풀고, 마지막 곡도 힘든 곡으로 끝내지 않는다.
  const slotsFor = (length: number) => {
    const slots: number[] = [];
    for (let i = 2; i < length - 1; i += HARD_STEP) slots.push(i);
    return slots;
  };
  // 힘든 곡 수에 따라 전체 길이도 달라지므로, 간격을 지킬 수 있는 만큼으로 줄인다.
  let hardCount = Math.min(hard.length, Math.floor(target * HARD_SHARE[condition]));
  const lengthWith = (count: number) => Math.min(target, soft.length + count);
  while (hardCount > 0 && (slotsFor(lengthWith(hardCount)).length < hardCount ||
    hardCount > Math.floor(lengthWith(hardCount) * HARD_SHARE[condition]))) hardCount--;
  const length = lengthWith(hardCount);
  const slots = slotsFor(length);
  const softPicked = soft.slice(0, length - hardCount);
  const hardPicked = hard.slice(0, hardCount);
  const hardAt = new Set(Array.from({ length: hardCount }, (_, i) =>
    slots[hardCount === 1 ? Math.floor((slots.length - 1) / 2) : Math.round(i * (slots.length - 1) / (hardCount - 1))]));

  // 편한 곡으로 시작한다.
  const pool = [...softPicked];
  const warmup = pool.splice(Math.max(0, pool.findIndex(item => item.strain === 1)), pool.length ? 1 : 0);
  const items: PlannedSong[] = [];
  for (let i = 0; i < length; i++) {
    if (i === 0 && warmup.length) items.push(warmup[0]);
    else items.push(takeNext(hardAt.has(i) ? hardPicked : pool, items.at(-1)));
  }
  return { items, target, short: items.length < target, skippedHard: condition === "tired" ? hard.length : 0 };
}

/** 한 곡만 같은 부담의 다른 곡으로 바꾼다. 없으면 더 편한 곡에서 찾는다. */
export function swapSong(items: PlannedSong[], index: number, candidates: PlannedSong[], avoid: ReadonlySet<string>, random: () => number = Math.random) {
  const current = items[index];
  if (!current) return null;
  const used = new Set(items.map(item => item.song.id));
  const free = rank(candidates.filter(c => !used.has(c.song.id) && !avoid.has(c.song.id) && c.strain <= current.strain), random);
  const next = free.find(c => c.strain === current.strain) ?? free[0];
  return next ? items.map((item, i) => i === index ? next : item) : null;
}
