import { normalizeForSearch } from "../utils/searchNormalize";
import type { ScoredCandidate } from "./types";
import { lyricsVersionKey } from "./versions";

/** A video title is untrusted. Only offer a spelling for the editor to confirm. */
export function suggestOriginalTitle(video: string, title: string, artists: string[], knownTitles: string[]) {
  if (!/\p{Script=Hangul}/u.test(title) || lyricsVersionKey(title) !== "original") return;
  const parts = video.normalize("NFKC").trim()
    .replace(/^[[(【](?:MR|karaoke|カラオケ|노래방|반주)[\])】]|[[(【](?:MR|karaoke|カラオケ|노래방|반주)[\])】]$/giu, " ")
    .trim().split(/\s+[-–—/]\s+/u);
  if (parts.length !== 2) return;
  const names = new Set(artists.map(normalizeForSearch).filter(Boolean));
  const [a, b] = parts;
  const matchA = names.has(normalizeForSearch(a));
  if (matchA === names.has(normalizeForSearch(b))) return;
  const candidate = matchA ? b : a;
  if (candidate.length > 100 || !/^[\p{Script=Han}\p{Script=Katakana}\p{Script=Hiragana}ー・\s!?]+$/u.test(candidate) ||
    !/[\p{Script=Han}\p{Script=Katakana}\p{Script=Hiragana}]/u.test(candidate) ||
    /ライブ|カバー|カラオケ|メドレー|リミックス/u.test(candidate) || lyricsVersionKey(candidate) !== "original") return;
  if (!knownTitles.some((t) => normalizeForSearch(t) === normalizeForSearch(candidate))) return candidate;
}

/** MR intros and cuts vary. Break display ties only, never change automatic selection. */
export function orderByMrDuration(pool: ScoredCandidate[], seconds: number) {
  if (!(seconds > 0 && Number.isFinite(seconds))) return pool;
  const gap = (c: ScoredCandidate) => c.duration && c.duration > 0 ? Math.abs(seconds - c.duration) : Infinity;
  const result: ScoredCandidate[] = [];
  for (let start = 0; start < pool.length;) {
    const first = pool[start];
    let end = start + 1;
    while (end < pool.length) {
      const next = pool[end];
      if (first.versionMismatch || next.versionMismatch || first.confirmationOnly || next.confirmationOnly ||
        first.confidence !== next.confidence || first.evidence?.level !== next.evidence?.level ||
        !!first.syncedLyrics !== !!next.syncedLyrics) break;
      end++;
    }
    result.push(...pool.slice(start, end).sort((a, b) => gap(a) - gap(b)));
    start = end;
  }
  return result;
}
