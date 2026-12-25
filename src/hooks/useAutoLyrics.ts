import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import type { Song } from "../types/song";
import { hasTimestamps, parseLyrics, stripLyricTracks } from "../utils/lyrics";
import { canRememberTitle, rememberedTitle, setRememberedTitle, subscribeTitleMemory, titleMemoryKey, titleMemorySnapshot } from "../lyrics/titleMemory";
import { getSongAliases } from "../utils/songAliases";
import { notify } from "../components/ui/feedback";
import { describeLyricsError, isAbort } from "../lyrics/errors";
import { buildPreview, clearLyricsBackup, readLyricsBackup, textForApply, writeLyricsBackup, type ApplyMode, type CandidatePreview } from "../lyrics/apply";
import { learnArtistAliases } from "../lyrics/artist";
import { deleteEntry, isAutoLyricsEnabled, isExpired, readEntry, writeEntry } from "../lyrics/cache";
import { lrclibLimiter } from "../lyrics/requestLimiter";
import { LrclibProvider } from "../lyrics/providers/lrclib";
import { MusicBrainzAliasProvider } from "../lyrics/providers/musicbrainz";
import { appliesToLyrics, buildResolvedLyrics, getWarp, isEntryValid, resolveLyricsDetailed, searchRankedDetailed } from "../lyrics/pipeline";
import { songAliasKey, type SongLyricsQuery } from "../lyrics/prepareBook";
import { searchRecordingLyrics } from "../lyrics/recordingSearch";
import { clampWarp, compareDurations, isIdentity, nudgeOffset, warpFromAnchors } from "../lyrics/warp";
import type { Anchor } from "../lyrics/warp";
import type { AliasProvider, ArtistCatalog, LyricsProvider, ScoredCandidate, SyncEntry, LyricsRequestDiagnostic, LyricsRequestObserver, RecordingLyricsResult, LyricsSearchStopReason } from "../lyrics/types";

/** 화면에 보여 줄 자동 가사/싱크 상태 */
export type AutoStatusKind =
  | "off" //       자동 기능이 필요 없거나 꺼져 있음 (저장된 싱크 가사가 있음 등)
  | "searching"
  | "synced"
  | "partial"
  | "lyrics-only"
  | "no-sync"
  | "needs-choice"
  | "mismatch"
  | "not-found"
  | "failed";

export interface AutoStatus {
  kind: AutoStatusKind;
  text: string;
  /** 부가 안내(경고) */
  notes: string[];
  /** 기술적인 세부 정보(출처, 일치도). 기본 화면에는 숨기고 "자세히 보기"에서만 보여준다 */
  detail?: string;
}

/** 확인된 가수·제목 표기만 저장한다. 가사는 넣지 않는다. */
const aliasStore = {
  read: () => localStorage.getItem("songbook:name-lookup:v1"),
  write: (text: string) => localStorage.setItem("songbook:name-lookup:v1", text),
};
let provider: LyricsProvider = new LrclibProvider(undefined, undefined, lrclibLimiter);
const defaultMb = new MusicBrainzAliasProvider(undefined, undefined, 1000, { retryDelayMs: 1500, store: aliasStore });
let aliasProvider: AliasProvider | undefined = defaultMb;
let catalog: ArtistCatalog | undefined = defaultMb;
/** 테스트/다른 provider 연결용 (alias 가 아티스트 검색도 지원하면 그대로 아티스트 탐색에도 쓴다) */
export function setLyricsProvider(p: LyricsProvider, alias?: AliasProvider, cat?: ArtistCatalog): void {
  provider = p;
  aliasProvider = alias;
  catalog = cat ?? (alias && "searchArtists" in alias ? (alias as unknown as ArtistCatalog) : undefined);
}
/** 노래 화면과 '가사 미리 찾기'가 함께 쓰는 검색. 결과를 저장하지는 않는다. */
export async function findSongLyrics(query: SongLyricsQuery, opts: { candidateId?: string; pool?: ScoredCandidate[]; signal?: AbortSignal; observe?: LyricsRequestObserver }) {
  const { songId, title, artist, ownLyrics, known, aliasKey, remembered } = query;
  const { entry, pool } = await resolveLyricsDetailed(
    { songId, title, artist, ownLyrics, titleAliases: known.titles, artistAliases: known.artists }, provider, { ...opts, aliasProvider });
  return { entry: { ...entry, aliasKey, rememberedTitle: opts.candidateId ? undefined : remembered }, pool };
}
export function getArtistCatalog(): ArtistCatalog | undefined {
  return catalog;
}

export function describeStatus(args: {
  searching: boolean;
  error: string | null;
  entry: SyncEntry | null;
  ownSynced: boolean;
  enabled: boolean;
  mrDuration?: number;
  videoId?: string;
}): AutoStatus {
  const { searching, error, entry, ownSynced, enabled, mrDuration, videoId } = args;
  if (ownSynced) return { kind: "off", text: "", notes: [] };
  if (searching) return { kind: "searching", text: "🎤 가사를 찾고 있어요...", notes: ["곡 제목과 가수 정보로 검색하고 있어요. 잠시만 기다려주세요."] };
  if (error) return { kind: "failed", text: `❌ 자동 싱크에 실패했어요 — ${error}`, notes: ["잠시 후 \"다시 찾기\"를 눌러주세요."] };
  if (!enabled && !entry) return { kind: "off", text: "", notes: [] };
  if (!entry) return { kind: "off", text: "", notes: [] };
  const notes = [...entry.warnings];
  const limited = entry.discovery?.stopReason === "rate-limit" || entry.discovery?.stopReason === "retry-after";
  if (limited) {
    const seconds = Math.ceil(((entry.discovery?.retryAt ?? 0) - Date.now()) / 1000);
    const message = seconds > 0 ? `가사 서비스 요청 제한 · 약 ${seconds}초 뒤에 다시 시도해 주세요` : "가사 서비스 요청 제한으로 검색이 중단됐어요";
    if (entry.outcome === "not-found") return { kind: "failed", text: message, notes };
    notes.push(message);
  }
  if (entry.outcome === "not-found" && entry.discovery?.budgetExhausted) {
    notes.push("일부 표기는 검색 횟수 상한에 도달해 확인하지 못했어요.");
  }
  const detail = [entry.source ? `출처 ${entry.source}` : "", entry.confidence !== undefined ? `일치 근거 ${entry.confidence >= 0.75 ? "충분" : entry.confidence >= 0.5 ? "확인 필요" : "부족"}` : ""].filter(Boolean).join(" · ") || undefined;
  if (entry.outcome === "synced" || entry.outcome === "partial") {
    const cmp = compareDurations(entry.candidate?.duration, mrDuration);
    const warp = getWarp(entry, videoId);
    if (cmp && !cmp.similar && isIdentity(warp)) {
      const sign = cmp.diff > 0 ? "길어요" : "짧아요";
      notes.push(`MR이 원곡보다 약 ${Math.abs(Math.round(cmp.diff))}초 ${sign} — 가사가 어긋나면 아래 "싱크 보정"으로 맞춰 주세요`);
    }
    if (entry.outcome === "partial") {
      const matched = entry.lines.filter((l) => l.matched).length;
      const total = entry.lines.filter((l) => l.text.trim()).length;
      return { kind: "partial", text: `⚠️ 일부 가사의 싱크를 찾지 못했어요 (${matched}/${total}줄)`, notes, detail };
    }
    return { kind: "synced", text: "✓ 가사를 찾아 싱크를 맞췄어요", notes, detail };
  }
  if (entry.outcome === "lyrics-only") return { kind: "lyrics-only", text: "가사만 찾았어요 — 싱크 정보가 없어 자동으로 따라가지는 않아요", notes };
  if (entry.outcome === "no-sync") return { kind: "no-sync", text: "싱크 정보를 찾지 못해 저장된 가사를 그대로 보여줘요", notes };
  if (entry.outcome === "needs-choice") return { kind: "needs-choice", text: entry.otherArtistOnly
    ? "이 가수의 가사는 찾지 못했어요 — 제목이 같은 다른 가수의 곡만 있어요" : "가사 후보를 확인하고 맞는 녹음을 골라 주세요", notes };
  if (entry.outcome === "mismatch") return { kind: "mismatch", text: "찾은 가사가 저장된 가사와 많이 달라서 적용하지 않았어요", notes };
  if (entry.discovery?.failures) return { kind: "failed", text: "일부 조회에 실패해 가사 검색을 완료하지 못했어요", notes: [...notes, "가사 미수록으로 판단할 수 없어요. 잠시 후 다시 찾아 주세요."] };
  return { kind: "not-found", text: "현재 연결된 가사 제공자에서 찾지 못했어요", notes: [...notes,
    entry.discovery?.withLyrics ? "가사 후보는 받았지만 같은 곡인지 확인하지 못했어요. 원어·가수·다른 표기를 확인해 주세요." : "검색한 표기로 가사를 받지 못했어요. 다른 표기나 제공자 등록 상태를 확인해 주세요.",
    "사용 권한이 있는 가사나 LRC를 곡 수정 화면에서 직접 입력할 수 있어요. 저장된 LRC는 기존 싱크 보정으로 맞출 수 있어요."] };
}

/**
 * 곡의 가사를 자동으로 찾고 싱크해서, 기존 SongMode/ConcertMode/OBS 가 그대로 읽을 수 있는 song 을 돌려준다.
 * - 저장된 가사에 이미 [mm:ss] 타임스탬프가 있으면 아무것도 하지 않는다 (기존 LRC 그대로)
 * - 저장된 Song 데이터는 절대 수정하지 않는다. 결과는 별도 캐시에만 저장된다.
 * - 곡이 바뀌거나 느린 응답이 늦게 도착해도 이전 곡의 결과가 적용되지 않는다 (요청 번호로 폐기)
 */
export interface AutoLyricsOptions {
  /** 곡 가사를 DB 에 저장한다 (관리자만 넘긴다). 없으면 "곡에 저장" 적용은 쓸 수 없고 이 브라우저 임시 적용만 된다 */
  save?: (lyrics: string) => Promise<void>;
  /** 현재 MR 길이(초) — 후보와 길이 차이를 미리보기에 보여 준다 */
  mrDuration?: number;
}

export function useAutoLyrics(rawSong: Song | undefined, hookOpts: AutoLyricsOptions = {}) {
  const saveFn = hookOpts.save;
  const mrDurationOpt = hookOpts.mrDuration;
  const [pool, setPool] = useState<ScoredCandidate[]>([]);
  const [diagnosticsEnabled, setDiagnosticsFlag] = useState(false);
  const [diagnostics, setDiagnostics] = useState<LyricsRequestDiagnostic[]>([]);
  const [diagnosticStopReason, setDiagnosticStopReason] = useState<LyricsSearchStopReason | undefined>();
  const diagnosticsFlag = useRef(false);
  const diagnosticRequest = useRef(0);
  const beginDiagnostics = useCallback((): LyricsRequestObserver | undefined => {
    const id = ++diagnosticRequest.current;
    if (!diagnosticsFlag.current) return undefined;
    setDiagnostics([]);
    setDiagnosticStopReason(undefined);
    return (request) => {
      if (!diagnosticsFlag.current || diagnosticRequest.current !== id) return;
      if (request.endpoint === "plan") setDiagnosticStopReason(request.stopReason);
      else setDiagnostics((previous) => [...previous, request].slice(-14));
    };
  }, []);
  const setDiagnosticsEnabled = useCallback((enabled: boolean) => {
    diagnosticsFlag.current = enabled;
    setDiagnosticsFlag(enabled);
    ++diagnosticRequest.current;
    setDiagnostics([]);
    setDiagnosticStopReason(undefined);
  }, []);
  const poolRef = useRef<ScoredCandidate[]>([]);
  const [listing, setListing] = useState(false);
  const [applyMsg, setApplyMsg] = useState<{ kind: "ok" | "error"; text: string } | null>(null);
  const [applying, setApplying] = useState(false);
  const [entry, setEntry] = useState<SyncEntry | null>(null);
  const [searching, setSearching] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [enabled, setEnabled] = useState(isAutoLyricsEnabled());
  const reqRef = useRef(0);
  const controller = useRef<AbortController | null>(null);
  const recordingController = useRef<AbortController | null>(null);
  const manualCandidates = useRef(new Set<string>());

  const rawLyrics = rawSong?.lyrics ?? "";
  // 발음/번역 보조 줄은 가사 줄 정렬·캐시 키에서 제외한다 (원문 기준)
  const ownLyrics = useMemo(() => stripLyricTracks(rawLyrics), [rawLyrics]);
  const aliasKey = songAliasKey(rawSong);
  const memoryKey = useMemo(() => titleMemoryKey(rawSong), [rawSong]);
  const memorySnapshot = useSyncExternalStore(subscribeTitleMemory, titleMemorySnapshot, () => "[]");
  // Update future searches without resetting an open preview or overwriting current lyrics.
  const remembered = useMemo(() => rememberedTitle(memoryKey, memorySnapshot), [memoryKey, memorySnapshot]);
  const baseAliases = useMemo(
    () => getSongAliases({ title: rawSong?.title ?? "", artist: rawSong?.artist ?? "", titleAliases: rawSong?.titleAliases, artistAliases: rawSong?.artistAliases }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [rawSong?.title, rawSong?.artist, aliasKey]
  );
  const known = useMemo(() => remembered
    ? { ...baseAliases, titles: [remembered, ...baseAliases.titles] } : baseAliases, [baseAliases, remembered]);
  const ownSynced = useMemo(() => hasTimestamps(parseLyrics(ownLyrics)), [ownLyrics]);
  const title = rawSong?.title ?? "";
  const artist = rawSong?.artist ?? "";
  const songId = rawSong?.id;
  const videoId = rawSong?.youtubeVideoId;

  useEffect(() => {
    const sync = () => setEnabled(isAutoLyricsEnabled());
    window.addEventListener("songbook-auto-lyrics-change", sync);
    return () => window.removeEventListener("songbook-auto-lyrics-change", sync);
  }, []);

  const run = useCallback(
    async (opts: { candidateId?: string } = {}) => {
      if (!songId) return;
      controller.current?.abort();
      const active = new AbortController();
      controller.current = active;
      const id = ++reqRef.current;
      setSearching(true);
      setError(null);
      try {
        const { entry: result, pool: found } = await findSongLyrics({ songId, title, artist, ownLyrics, known, aliasKey, remembered },
          { candidateId: opts.candidateId, signal: active.signal, observe: beginDiagnostics(), pool: opts.candidateId ? poolRef.current : undefined });
        if (id !== reqRef.current) return; // 곡이 바뀌었거나 더 새로운 요청이 있음 → 이 결과는 버린다
        poolRef.current = found;
        setPool(found);
        writeEntry(result);
        setEntry(result);
        // 사용자가 직접 확인한 후보면 아티스트 표기(예: 아이유 ↔ IU)를 별칭으로 기억해 다음 검색부터 바로 맞춘다
        if (opts.candidateId && result.candidate && !manualCandidates.current.has(opts.candidateId) && !found.some((c) => c.id === opts.candidateId && c.confirmationOnly)) learnArtistAliases(artist, result.candidate.artist);
      } catch (e) {
        if (id !== reqRef.current || isAbort(e)) return;
        setError(describeLyricsError(e)); // 일시적 실패는 캐시하지 않는다 (오류 종류별 문구)
      } finally {
        if (id === reqRef.current) setSearching(false);
      }
    },
    [songId, title, artist, ownLyrics, known, aliasKey, remembered, beginDiagnostics]
  );

  useEffect(() => () => {
    ++reqRef.current;
    controller.current?.abort();
    recordingController.current?.abort();
  }, [songId, title, artist, ownLyrics, ownSynced, enabled, aliasKey]);

  // 곡이 바뀌면: 캐시 확인 → 없거나 무효면 검색
  useEffect(() => {
    const myReq = ++reqRef.current;
    setError(null);
    setSearching(false);
    ++diagnosticRequest.current;
    setDiagnostics([]);
    setDiagnosticStopReason(undefined);
    poolRef.current = [];
    manualCandidates.current.clear();
    setListing(false);
    setPool([]);
    setApplyMsg(null);
    if (!songId || ownSynced) {
      setEntry(null);
      return;
    }
    const cached = readEntry(songId);
    if (cached) {
      if (isEntryValid(cached, { title, artist, ownLyrics }) && !isExpired(cached, Date.now(), aliasKey, remembered)) {
        setEntry(cached);
        return;
      }
      deleteEntry(songId); // 곡 정보가 바뀌었거나 만료됨 → 버린다
    }
    setEntry(null);
    if (!enabled) return;
    reqRef.current = myReq - 1; // run()이 새 요청 번호를 받도록
    void run();
    // run 은 위 의존성(곡 정보)이 바뀔 때 새로 만들어지므로 같은 키로 한 번만 실행된다
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [songId, title, artist, ownLyrics, ownSynced, enabled, aliasKey]);

  // Reject stale results during the render before the cache-reset effect runs, too.
  const applied = Boolean(entry && isEntryValid(entry, { title, artist, ownLyrics }) && appliesToLyrics(entry, ownLyrics));
  const song = useMemo(() => {
    if (!rawSong || !entry || !applied) return rawSong;
    return { ...rawSong, lyrics: buildResolvedLyrics(entry, videoId, ownLyrics) };
  }, [rawSong, entry, applied, videoId, ownLyrics]);

  const saveWarp = useCallback(
    (warp: { offset: number; ratio: number }) => {
      setEntry((cur) => {
        if (!cur) return cur;
        const next = { ...cur, warps: { ...cur.warps, [videoId ?? ""]: clampWarp(warp) } };
        writeEntry(next);
        return next;
      });
    },
    [videoId]
  );

  /** 후보 목록만 새로 받아 온다 (자동 선택/캐시와 무관, 사용자가 누를 때만). 본문까지 받으므로 미리보기에 추가 요청이 필요 없다 */
  const loadCandidates = useCallback(async () => {
    if (!songId) return;
    setListing(true);
    setError(null);
    try {
      const { candidates: ranked, diagnostics: summary } = await searchRankedDetailed({ songId, title, artist, ownLyrics, titleAliases: known.titles, artistAliases: known.artists }, provider, { aliasProvider, observe: beginDiagnostics() });
      poolRef.current = ranked;
      setPool(ranked);
      if (summary.failures && !ranked.length) setError("일부 조회에 실패해 검색을 완료하지 못했어요. 가사 없음으로 판단할 수 없어요.");
    } catch (e) {
      if (!isAbort(e)) setError(describeLyricsError(e));
    } finally {
      setListing(false);
    }
  }, [songId, title, artist, ownLyrics, known, beginDiagnostics]);

  /**
   * 아티스트 곡 목록(MusicBrainz)에서 사용자가 직접 고른 곡으로 가사 후보를 다시 찾는다 (LRCLIB).
   * 이 곡의 원어 제목·MusicBrainz 가 알려 준 다른 표기로 찾고, 결과를 후보 목록(pool)으로 바꾼다. 자동 선택은 하지 않는다.
   * 후보 id와 완료/빈 결과/미완료/실패 상태를 함께 돌려줘 오류를 가사 없음으로 표시하지 않는다.
   */
  const searchForRecording = useCallback(
    async (rec: { title: string; altTitles?: string[]; artist: string; artistAliases?: string[]; referenceDuration?: number },
      manual = false): Promise<RecordingLyricsResult> => {
      if (!songId || !rec.title.trim()) return { status: "failed", ids: [], message: "검색할 곡 제목을 입력해 주세요" };
      recordingController.current?.abort();
      const active = new AbortController();
      recordingController.current = active;
      setListing(true);
      if (!manual) setError(null);
      try {
        const { candidates: ranked, result } = await searchRecordingLyrics(
          { songId, title: rec.title.trim(), artist: rec.artist.trim(), ownLyrics, titleAliases: rec.altTitles, artistAliases: rec.artistAliases, referenceDuration: rec.referenceDuration },
          provider, beginDiagnostics(), { signal: active.signal, originalTitle: manual ? title : undefined }
        );
        if (active.signal.aborted) return { status: "failed", ids: [], message: "검색을 취소했어요" };
        if (manual) {
          for (const id of result.ids) manualCandidates.current.add(id);
          const ids = new Set(result.ids);
          poolRef.current = [...poolRef.current.filter((candidate) => !ids.has(candidate.id)), ...ranked];
        } else {
          poolRef.current = ranked;
        }
        setPool(poolRef.current);
        if (!manual && result.status === "failed") setError(result.message ?? "가사 검색에 실패했어요");
        return result;
      } catch (e) {
        if (!manual && !isAbort(e) && !active.signal.aborted) setError(describeLyricsError(e));
        return { status: "failed", ids: [], message: isAbort(e) ? "검색을 취소했어요" : describeLyricsError(e) };
      } finally {
        if (recordingController.current === active && !active.signal.aborted) setListing(false);
      }
    },
    [songId, title, ownLyrics, beginDiagnostics]
  );

  const previewOf = useCallback(
    (candidateId: string, mrDuration?: number): CandidatePreview | null => {
      const c = poolRef.current.find((x) => x.id === candidateId) ?? pool.find((x) => x.id === candidateId);
      return c ? buildPreview(c, { ownLyrics: rawLyrics, mrDuration: mrDuration ?? mrDurationOpt }) : null;
    },
    [pool, rawLyrics, mrDurationOpt]
  );

  /**
   * 후보 가사를 곡에 저장하고 적용한다. 저장이 실패하면 아무것도 바꾸지 않는다(기존 가사 유지).
   * 덮어쓰기 전에 기존 가사를 이 브라우저에 1회 백업한다 (undoApply 로 되돌릴 수 있다).
   */
  const applyCandidate = useCallback(
    async (candidateId: string, mode: ApplyMode, textOverride?: string): Promise<boolean> => {
      if (!songId || !saveFn) return false;
      const preview = previewOf(candidateId);
      const text = preview ? (textOverride && textOverride.trim() ? textOverride : textForApply(preview, mode)) : null;
      if (!preview || !text) {
        setApplyMsg({ kind: "error", text: "적용할 가사를 만들지 못했어요" });
        return false;
      }
      setApplying(true);
      setApplyMsg(null);
      try {
        if (rawLyrics.trim()) writeLyricsBackup(songId, rawLyrics);
        await saveFn(text);
        deleteEntry(songId); // 저장된 가사가 바뀌었으니 임시 자동 결과는 필요 없다
        setEntry(null);
        const okText = preview.synced ? "가사를 저장했어요 — 싱크가 바로 적용돼요" : "가사를 저장했어요 (싱크 없음)";
        setApplyMsg({ kind: "ok", text: okText });
        notify(okText); // 저장된 싱크 가사가 생기면 이 패널은 사라지므로 토스트로도 알린다
        return true;
      } catch (e) {
        setApplyMsg({ kind: "error", text: `저장하지 못했어요 — 기존 가사는 그대로예요${e instanceof Error && e.message ? ` (${e.message})` : ""}` });
        return false;
      } finally {
        setApplying(false);
      }
    },
    [songId, saveFn, previewOf, rawLyrics]
  );

  /** 가사 텍스트를 그대로 저장한다 (발음 저장 등). 기존 가사는 1회 백업하고, 저장 실패 시 아무것도 바꾸지 않는다 */
  const saveLyricsText = useCallback(
    async (text: string, okMessage: string): Promise<boolean> => {
      if (!songId || !saveFn) return false;
      setApplying(true);
      setApplyMsg(null);
      try {
        if (rawLyrics.trim()) writeLyricsBackup(songId, rawLyrics);
        await saveFn(text);
        setApplyMsg({ kind: "ok", text: okMessage });
        notify(okMessage);
        return true;
      } catch (e) {
        setApplyMsg({ kind: "error", text: `저장하지 못했어요 — 기존 가사는 그대로예요${e instanceof Error && e.message ? ` (${e.message})` : ""}` });
        return false;
      } finally {
        setApplying(false);
      }
    },
    [songId, saveFn, rawLyrics]
  );

  const undoApply = useCallback(async (): Promise<boolean> => {
    if (!songId || !saveFn) return false;
    const b = readLyricsBackup(songId);
    if (!b) return false;
    try {
      await saveFn(b.lyrics);
      clearLyricsBackup(songId);
      setApplyMsg({ kind: "ok", text: "이전 가사로 되돌렸어요" });
      return true;
    } catch {
      setApplyMsg({ kind: "error", text: "되돌리지 못했어요" });
      return false;
    }
  }, [songId, saveFn]);

  return {
    diagnostics, diagnosticStopReason, diagnosticsEnabled, setDiagnosticsEnabled,
    candidates: pool,
    remembered,
    canRemember: (c: ScoredCandidate) => !remembered && canRememberTitle(rawSong, c),
    changeTitleMemory: (candidate?: ScoredCandidate) => {
      if (candidate && (!pool.includes(candidate) || !canRememberTitle(rawSong, candidate))) return;
      if (!setRememberedTitle(memoryKey, candidate?.title)) {
        notify("브라우저 저장소를 사용할 수 없어 원제 기억을 변경하지 못했어요.");
        return;
      }
      notify(candidate ? "다음 가사 검색부터 이 원제도 찾아요." : "기억한 원제를 지웠어요. 현재 가사는 그대로 유지돼요.");
    },
    listing,
    loadCandidates,
    searchForRecording,
    previewOf,
    applyCandidate,
    undoApply,
    saveLyricsText,
    canSave: Boolean(saveFn),
    hasBackup: songId ? readLyricsBackup(songId) !== null : false,
    applyMsg,
    applying,
    song,
    rawSong,
    entry,
    searching,
    error,
    enabled,
    applied,
    ownSynced,
    warp: entry ? getWarp(entry, videoId) : { offset: 0, ratio: 1 },
    refresh: () => {
      if (songId) deleteEntry(songId);
      setEntry(null);
      return run();
    },
    choose: (candidateId: string) => run({ candidateId }),
    clear: () => {
      if (songId) deleteEntry(songId);
      setEntry(null);
      setError(null);
    },
    /** MR 싱크 보정: direction +1 = 가사 늦게(offset 증가), -1 = 가사 빠르게(offset 감소). 간격은 0.1초(=1) ~ 1.0초(=10) */
    nudge: (stepTenths: number, direction: 1 | -1) => {
      if (!entry) return;
      const cur = getWarp(entry, videoId);
      saveWarp({ ...cur, offset: nudgeOffset(cur.offset, stepTenths, direction) });
    },
    resetWarp: () => saveWarp({ offset: 0, ratio: 1 }),
    /** "현재 부분이 싱크 시작" (자동 찾은 가사): 화면에 보이는 줄 시간(보정 포함)을 nowSec 로 옮기도록 기존 보정에 차이만큼 더한다 */
    shiftWarp: (deltaSec: number): boolean => {
      if (!entry || !Number.isFinite(deltaSec)) return false;
      const cur = getWarp(entry, videoId);
      const next = clampWarp({ ...cur, offset: Math.round((cur.offset + deltaSec) * 10) / 10 });
      if (Math.abs(cur.offset + deltaSec - next.offset) > 0.05) return false; // 한도 초과
      saveWarp(next);
      return true;
    },
    /** "지금이 첫 소절 시작" — 현재 재생 시간을 첫 싱크 줄의 대응점으로 삼아 오프셋을 맞춘다 */
    anchorFirstLine: (nowSec: number): boolean => {
      if (!entry) return false;
      const first = entry.lines.find((l) => l.matched && l.time !== null);
      if (!first || first.time === null) return false;
      const anchors: Anchor[] = [{ ref: first.time, actual: nowSec }];
      const w = warpFromAnchors(anchors);
      if (!w) return false;
      saveWarp(w);
      return true;
    },
  };
}
