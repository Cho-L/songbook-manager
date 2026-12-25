import { parseLrc } from "./lrc";
import { normalizeText } from "./text";
import type { ScoredCandidate } from "./types";

/**
 * LRCLIB에는 인기 곡이 같은 가사로 최대 20건씩 중복 등록돼 있다 (2026-12-25, 노래책의 18곡으로 확인).
 * 제목·가수·버전 검사를 통과한 후보들 가운데 가장 많이 등록된 녹음을 고른다.
 * 근거가 부족하면 undefined를 돌려주고, 호출한 쪽은 이전처럼 사용자에게 고르게 한다.
 */
const SAME_LYRICS = 0.5;
const DURATION_WINDOW_SEC = 2;
const CJK = /[\p{Script=Hangul}\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}]/gu;

interface Item { candidate: ScoredCandidate; lines: Set<string>; firstTime?: number }
interface Group { lines: Set<string>; items: Item[]; cjk: number }

function readItem(candidate: ScoredCandidate): Item {
  const timed = candidate.syncedLyrics ? parseLrc(candidate.syncedLyrics).filter((line) => line.text.trim()) : [];
  const texts = candidate.plainLyrics?.split("\n") ?? timed.map((line) => line.text);
  return { candidate, lines: new Set(texts.map(normalizeText).filter((text) => text.length > 2)), firstTime: timed[0]?.time ?? undefined };
}

function overlap(a: Set<string>, b: Set<string>): number {
  let shared = 0;
  for (const line of a) if (b.has(line)) shared++;
  return shared / Math.max(1, Math.min(a.size, b.size));
}

export function chooseCommonRecording(contenders: ScoredCandidate[]): ScoredCandidate | undefined {
  let groups: Group[] = [];
  for (const item of contenders.map(readItem)) {
    if (!item.lines.size) continue;
    const group = groups.find((g) => overlap(g.lines, item.lines) >= SAME_LYRICS);
    if (group) group.items.push(item);
    else {
      const text = [...item.lines].join("");
      groups.push({ lines: item.lines, items: [item], cjk: (text.match(CJK)?.length ?? 0) / text.length });
    }
  }
  // 한글·일본어 가사가 있으면 영문자로만 적은 발음 표기나 번역 가사는 후보에서 뺀다.
  if (groups.some((g) => g.cjk >= 0.2)) groups = groups.filter((g) => g.cjk >= 0.1);
  groups.sort((a, b) => b.items.length - a.items.length);
  // 서로 다른 가사가 비슷하게 많으면 어느 쪽이 맞는지 알 수 없다.
  if (!groups.length || (groups[1] && groups[0].items.length < groups[1].items.length * 2)) return undefined;

  const items = groups[0].items.filter((item) => item.candidate.duration !== undefined);
  const anySynced = items.some((item) => item.candidate.syncedLyrics);
  // 길이가 2초 안에 모인 기록이 가장 많은 구간. 음원이 다르면 시작 시점도 달라 싱크가 어긋나기 때문이다.
  // 시간 정보가 없는 기록도 "이 길이가 맞다"는 근거로는 센다.
  let common: Item[] = [];
  for (const start of items) {
    const from = start.candidate.duration!;
    const near = items.filter((item) => item.candidate.duration! >= from && item.candidate.duration! <= from + DURATION_WINDOW_SEC);
    if (near.length > common.length && (!anySynced || near.some((item) => item.candidate.syncedLyrics))) common = near;
  }
  if (common.length < 2) return undefined;
  if (!anySynced) return common[0].candidate;
  // 첫 소절 시각이 가운데인 기록을 골라, 혼자 어긋나게 등록된 싱크를 피한다.
  const byTime = common.filter((item) => item.firstTime !== undefined).sort((a, b) => a.firstTime! - b.firstTime!);
  return byTime[Math.floor((byTime.length - 1) / 2)]?.candidate;
}
