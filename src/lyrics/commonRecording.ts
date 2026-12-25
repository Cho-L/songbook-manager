import { parseLrc } from "./lrc";
import { dedupeCandidates, isAutoAccept } from "./matching";
import { normalizeText } from "./text";
import type { ScoredCandidate } from "./types";

/**
 * LRCLIB에는 인기 곡이 같은 가사로 최대 20건씩 중복 등록돼 있다 (2026-12-25, 노래책의 18곡으로 확인).
 * 제목·가수·버전 검사를 통과한 후보들 가운데 가장 많이 등록된 녹음을 고른다.
 * 근거가 부족하면 undefined를 돌려주고, 호출한 쪽은 이전처럼 사용자에게 고르게 한다.
 */
const SAME_LYRICS = 0.5;
const DURATION_WINDOW_SEC = 2;
/** 받아 적은 방식만 다른 같은 녹음: 줄이 시작하는 시각이 거의 모두 겹치고, 같은 줄도 어느 정도 있다 */
const SAME_TIMING = 0.85;
const TIMING_TOLERANCE_SEC = 0.7;
const SOME_SHARED_LYRICS = 0.25;
/** 줄이 몇 개 없으면 시각이 겹쳐도 우연일 수 있다 */
const MIN_TIMED_LINES = 6;
const HANGUL = /\p{Script=Hangul}/u;
const KANA = /[\p{Script=Hiragana}\p{Script=Katakana}]/u;
const CJK = /[\p{Script=Hangul}\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}]/u;

interface Item { candidate: ScoredCandidate; lines: Set<string>; times: number[]; duration?: number; firstTime?: number }
interface Group { items: Item[]; native: number; script: "ko" | "ja" | "other" }

const ratio = (lines: Set<string>, pattern: RegExp) => [...lines].filter((line) => pattern.test(line)).length / Math.max(1, lines.size);

function readItem(candidate: ScoredCandidate): Item {
  const timed = candidate.syncedLyrics ? parseLrc(candidate.syncedLyrics).filter((line) => line.text.trim()) : [];
  const texts = candidate.plainLyrics?.split("\n") ?? timed.map((line) => line.text);
  const times = timed.map((line) => line.time).filter((time): time is number => time !== null);
  // 마지막 소절보다 짧은 길이는 미리듣기 음원으로 등록된 값이라 믿지 않는다.
  const cut = candidate.duration !== undefined && times.length > 0 && times[times.length - 1] > candidate.duration + 5;
  return { candidate, lines: new Set(texts.map(normalizeText).filter((text) => text.length > 2)), times,
    duration: cut ? undefined : candidate.duration, firstTime: times[0] };
}

function overlap(a: Set<string>, b: Set<string>): number {
  let shared = 0;
  for (const line of a) if (b.has(line)) shared++;
  return shared / Math.max(1, Math.min(a.size, b.size));
}

function sameTiming(a: Item, b: Item): boolean {
  const near = (from: number[], to: number[]) => from.filter((x) => to.some((y) => Math.abs(x - y) <= TIMING_TOLERANCE_SEC)).length / from.length;
  return Math.min(a.times.length, b.times.length) >= MIN_TIMED_LINES && near(a.times, b.times) >= SAME_TIMING && near(b.times, a.times) >= SAME_TIMING;
}

function scriptOf(lines: Set<string>): Group["script"] {
  const ko = ratio(lines, HANGUL), ja = ratio(lines, KANA);
  return ko < 0.1 && ja < 0.1 ? "other" : ko >= ja ? "ko" : "ja";
}

function groupByLyrics(items: Item[]): Group[] {
  const groups: Group[] = [];
  for (const item of items) {
    if (!item.lines.size) continue;
    const script = scriptOf(item.lines);
    const group = groups.find((g) => {
      const shared = overlap(g.items[0].lines, item.lines);
      return shared >= SAME_LYRICS || (g.script === script && shared >= SOME_SHARED_LYRICS && sameTiming(g.items[0], item));
    });
    if (group) group.items.push(item);
    else groups.push({ items: [item], native: ratio(item.lines, CJK), script });
  }
  return groups;
}

const near = (a: Item, b: Item) => a.duration !== undefined && b.duration !== undefined && Math.abs(a.duration - b.duration) <= DURATION_WINDOW_SEC;

/** exact: 제목이 가장 잘 맞는 후보들. 이들과 가사가 다른 묶음은 고르지 않는다. */
export function chooseCommonRecording(contenders: ScoredCandidate[], exact: ScoredCandidate[] = contenders): ScoredCandidate | undefined {
  const all = groupByLyrics(contenders.map(readItem)).filter((g) => g.items.some((item) => exact.includes(item.candidate)));
  // 한글·일본어 가사가 있으면 영문자로만 적은 발음 표기나 번역 가사는 후보에서 뺀다.
  const groups = all.some((g) => g.native >= 0.2) ? all.filter((g) => g.native >= 0.1) : all;
  groups.sort((a, b) => b.items.length - a.items.length);
  // 서로 다른 가사가 비슷하게 많으면 어느 쪽이 맞는지 알 수 없다.
  if (!groups.length || (groups[1] && groups[0].items.length < groups[1].items.length * 2)) return undefined;

  const items = groups[0].items.filter((item) => item.duration !== undefined);
  const anySynced = items.some((item) => item.candidate.syncedLyrics);
  // 길이가 2초 안에 모인 기록이 가장 많은 구간. 음원이 다르면 시작 시점도 달라 싱크가 어긋나기 때문이다.
  // 시간 정보가 없는 기록도 "이 길이가 맞다"는 근거로는 센다.
  let common: Item[] = [];
  for (const start of items) {
    const from = start.duration!;
    const cluster = items.filter((item) => item.duration! >= from && item.duration! <= from + DURATION_WINDOW_SEC);
    if (cluster.length > common.length && (!anySynced || cluster.some((item) => item.candidate.syncedLyrics))) common = cluster;
  }
  if (common.length >= 2) {
    if (!anySynced) return common[0].candidate;
    // 첫 소절 시각이 가운데인 기록을 골라, 혼자 어긋나게 등록된 싱크를 피한다.
    const byTime = common.filter((item) => item.firstTime !== undefined).sort((a, b) => a.firstTime! - b.firstTime!);
    return byTime[Math.floor((byTime.length - 1) / 2)]?.candidate;
  }

  // 등록된 길이는 달라도 줄마다 시각이 같으면 어느 것을 골라도 싱크가 같다.
  const synced = groups[0].items.filter((item) => item.times.length > 0);
  if (synced.length >= 2) {
    const best = synced.map((item) => ({ item, peers: synced.filter((other) => sameTiming(item, other)).length }))
      .sort((a, b) => b.peers - a.peers || Number(b.item.duration !== undefined) - Number(a.item.duration !== undefined))[0];
    return best.peers >= 2 && best.peers * 2 > synced.length ? best.item.candidate : undefined;
  }
  // 원문 가사는 하나뿐이지만, 발음 표기로 등록된 같은 길이의 기록이 있으면 그 녹음이 맞다.
  const romanized = all.filter((g) => !groups.includes(g)).flatMap((g) => g.items);
  return synced.length === 1 && groups.length === 1 && romanized.some((item) => near(item, synced[0])) ? synced[0].candidate : undefined;
}

/** 자동으로 골라도 되는 후보들과, 그 가운데 고른 녹음. contenders가 둘 이상인데 common이 없으면 사람이 골라야 한다. */
export function pickRecording(ranked: ScoredCandidate[], hasArtist: boolean): { contenders: ScoredCandidate[]; common?: ScoredCandidate } {
  const top = ranked[0];
  if (!top) return { contenders: [] };
  const within = (title: number) => dedupeCandidates(ranked.filter((c) => isAutoAccept(c, hasArtist) &&
    Math.abs(top.titleSimilarity - c.titleSimilarity) <= title && Math.abs(top.artistSimilarity - c.artistSimilarity) <= 0.05));
  const contenders = within(0.05);
  if (contenders.length < 2 || !isAutoAccept(top, hasArtist)) return { contenders };
  // "곡 (Song)"과 "곡 Song"처럼 괄호만 다른 표기도 같은 녹음이라는 근거로 함께 센다.
  return { contenders, common: chooseCommonRecording(within(0.12), contenders) };
}
