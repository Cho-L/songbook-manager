import type { Song } from "../types/song";
import { hasTimestamps, parseLyrics, stripLyricTracks } from "../utils/lyrics";
import { getSongAliases, type SongAliases } from "../utils/songAliases";
import { isExpired, readEntry } from "./cache";
import { isAbort } from "./errors";
import { AUTO_ACCEPT_MIN_ARTIST } from "./matching";
import { appliesToLyrics, buildResolvedLyrics, isEntryValid } from "./pipeline";
import { normalizeText } from "./text";
import { rememberedTitle, titleMemoryKey } from "./titleMemory";
import type { ScoredCandidate, SyncEntry } from "./types";
import { hasLyricsVersion, lyricsVersionsMatch } from "./versions";

/** 곡 하나를 자동으로 찾을 때 쓰는 값. 노래 화면(useAutoLyrics)과 미리 찾기가 같은 결과를 내도록 한곳에서 만든다. */
export interface SongLyricsQuery {
  songId: string;
  title: string;
  artist: string;
  ownLyrics: string;
  known: SongAliases;
  aliasKey: string;
  remembered?: string;
}

export const songAliasKey = (song?: Pick<Song, "titleAliases" | "artistAliases">) => JSON.stringify([song?.titleAliases ?? [], song?.artistAliases ?? []]);

export function songLyricsQuery(song: Song): SongLyricsQuery {
  const remembered = rememberedTitle(titleMemoryKey(song));
  const aliases = getSongAliases(song);
  return { songId: song.id, title: song.title, artist: song.artist, ownLyrics: stripLyricTracks(song.lyrics), aliasKey: songAliasKey(song),
    known: remembered ? { ...aliases, titles: [remembered, ...aliases.titles] } : aliases, remembered };
}

/** ready: 전체 싱크 · partial: 일부 싱크 · untimed: 시간 없는 가사 · choose: 후보 중에 골라야 함 · missing: 못 찾음 · todo: 아직 안 찾음 */
export type LyricsReadiness = "ready" | "partial" | "untimed" | "choose" | "missing" | "todo";

export function entryReadiness(entry: SyncEntry): LyricsReadiness {
  if (entry.outcome === "partial") return "partial";
  if (entry.outcome === "synced") return entry.lines.some(line => line.text.trim() && line.time === null) ? "partial" : "ready";
  if (entry.outcome === "needs-choice") return "choose";
  // 조회가 일부 실패한 "못 찾음"은 정말 없는지 알 수 없으므로 다시 찾는다.
  if (entry.outcome === "not-found") return entry.discovery?.failures ? "todo" : "missing";
  return "untimed";
}

/** 공연 화면과 같은 우선순위로 저장 가사와 유효한 브라우저 결과를 고른다. 네트워크 검색은 하지 않는다. */
export function preparedLyrics(song: Song, now = Date.now()) {
  const saved = parseLyrics(song.lyrics).filter(line => line.text.trim());
  const result = (readiness: LyricsReadiness, lines = saved, local = false) => ({ readiness, lines, local });
  if (hasTimestamps(saved)) return result(saved.every(line => line.time !== null) ? "ready" : "partial");
  const entry = readEntry(song.id);
  if (!entry) return result("todo");
  const query = songLyricsQuery(song);
  if (!isEntryValid(entry, query) || isExpired(entry, now, query.aliasKey, query.remembered)) return result("todo");
  if (!appliesToLyrics(entry, query.ownLyrics)) return result(entry.outcome === "synced" || entry.outcome === "partial" ? "todo" : entryReadiness(entry));
  const lines = parseLyrics(buildResolvedLyrics(entry, song.youtubeVideoId, query.ownLyrics)).filter(line => line.text.trim());
  const state = entryReadiness(entry);
  return result(state === "ready" && lines.some(line => line.time === null) ? "partial" : state, lines, true);
}

export function songReadiness(song: Song, now = Date.now()): LyricsReadiness {
  return preparedLyrics(song, now).readiness;
}

export type PrepareStop = "finished" | "stopped" | "service" | "storage";
const MAX_FAILURES_IN_A_ROW = 3;

/** 한 곡씩 차례로 찾는다. 서비스가 계속 실패하거나 저장 공간이 없으면 멈춘다. 이미 찾은 결과는 남는다. */
export async function prepareSongs(songs: Song[], find: (song: Song, signal: AbortSignal) => Promise<{ entry: SyncEntry; stored: boolean }>,
  onResult: (song: Song, result: LyricsReadiness | "failed") => void, signal: AbortSignal): Promise<PrepareStop> {
  let failures = 0;
  for (const song of songs) {
    if (signal.aborted) return "stopped";
    try {
      const { entry, stored } = await find(song, signal);
      if (signal.aborted) return "stopped";
      if (!stored) return "storage";
      const readiness = entryReadiness(entry);
      const limited = entry.discovery?.stopReason === "rate-limit" || entry.discovery?.stopReason === "retry-after";
      onResult(song, readiness === "todo" ? "failed" : readiness);
      if (limited && readiness !== "ready") return "service";
      failures = 0;
    } catch (error) {
      if (signal.aborted || isAbort(error)) return "stopped";
      onResult(song, "failed");
      if (++failures >= MAX_FAILURES_IN_A_ROW) return "service";
    }
  }
  return "finished";
}

/** 사용자가 맞다고 고른 후보의 제목. 곡의 제목 별칭으로 저장하면 다른 기기에서도 스스로 찾는다. 다른 가수의 곡이면 저장하지 않는다. */
export function confirmedTitleAlias(song: Song, candidate: Pick<ScoredCandidate, "title" | "artistSimilarity">): string | undefined {
  // 편집 화면이 쉼표로 별칭을 나누므로 쉼표는 넣지 않는다. 검색과 비교는 쉼표를 무시한다.
  const title = candidate.title.normalize("NFKC").replace(/[,;、\s]+/gu, " ").trim();
  if (!title || title.length > 100 || candidate.artistSimilarity < AUTO_ACCEPT_MIN_ARTIST) return undefined;
  if (hasLyricsVersion(title) || !lyricsVersionsMatch(song.title, title)) return undefined;
  return [song.title, ...getSongAliases(song).titles].some((known) => normalizeText(known) === normalizeText(title)) ? undefined : title;
}
