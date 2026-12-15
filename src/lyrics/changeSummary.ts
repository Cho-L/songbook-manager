import { parseLyrics, type LyricLine } from "../utils/lyrics";
import { parseLrc } from "./lrc";
import { validateLines } from "./synchronizers";

export function hasUsableSync(raw?: string) {
  if (!raw) return false;
  const lines = parseLrc(raw);
  return !validateLines(lines) && lines.some(line => line.time !== null && line.text.trim());
}

function counts(lines: LyricLine[]) {
  const words = lines.filter(line => line.text.trim());
  return {
    원문: words.length,
    싱크: words.filter(line => line.time !== null).length,
    발음: words.filter(line => line.pron).length,
    번역: words.filter(line => line.trans).length,
  };
}

export function compareLyrics(original: string, proposed: string) {
  const before = parseLyrics(original);
  const after = parseLyrics(proposed);
  const saved = counts(before);
  const result = counts(after);
  const warnings: string[] = [];
  for (const key of ["싱크", "발음", "번역"] as const) {
    if (saved[key] > result[key]) {
      warnings.push(result[key] ? `${key} 줄이 ${saved[key]}줄에서 ${result[key]}줄로 줄어요.` : `기존 ${key} ${saved[key]}줄이 모두 사라져요.`);
    }
  }
  for (const [field, label] of [["pron", "발음"], ["trans", "번역"]] as const) {
    if (!saved[label] || saved[label] > result[label]) continue;
    const values = (lines: LyricLine[]) => lines.filter(line => line[field]).map(line => [line.text, line[field]]);
    if (JSON.stringify(values(before)) !== JSON.stringify(values(after))) warnings.push(`기존 ${label} 내용이나 연결된 원문이 달라져요.`);
  }
  return { before, after, saved, result, warnings };
}
