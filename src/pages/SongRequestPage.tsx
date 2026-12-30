import { signatureFor, coverImage } from "../utils/signatureLooks";
import { finishStyle } from "../utils/studioFinish";
import { isStageBackdrop } from "../types/bookDesign";
import { viewerRefreshMs } from "../utils/publicPoll";
import { ViewerQueue } from "../components/ViewerQueue";
import { LivePoll } from "../components/LivePoll";
import { songQueueStatus } from "../utils/bookQueue";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Link, useParams, useSearchParams } from "react-router-dom";
import { Check, ChevronLeft, Send, X } from "lucide-react";
import type { Song } from "../types/song";
import { useBookDesign } from "../hooks/useBookDesign";
import { getBookAppearance } from "../utils/bookAppearance";
import { getChromeCssVars } from "../utils/color";
import { findChatRequestSongs, searchSongs } from "../utils/search";
import { QuickSearch } from "../components/layout/QuickSearch";
import { profileRepository } from "../services/profileRepository";
import "./SongRequestPage.css";
import { getPublicRequestClient, type SubmitResult, type ViewerQueueState } from "../services/songRequestRepository";
import { NAME_MAX } from "../utils/songRequest";

const LEGACY_NAME_KEY = "songbook:requester-name";
const PAGE_SIZE = 30;
type ReqSort = "title" | "artist" | "recent";
const SORTS: { id: ReqSort; label: string }[] = [
  { id: "title", label: "제목순" },
  { id: "artist", label: "가수순" },
  { id: "recent", label: "최근 추가" },
];

interface Props {
  songs: Song[];
  loading: boolean;
  error: string | null;
}

/**
 * 시청자용 신청곡 페이지 (로그인 불필요).
 * 노래책 목록에서 찾거나 곡 상세 링크로 고른다. 신청은 서버(/api/song-requests)가 검증·접수하고,
 * 이 화면은 결과 문구만 보여준다.
 */
export function SongRequestPage({ songs, loading, error }: Props) {
  const { ownerId } = useParams();
  const [searchParams, setSearchParams] = useSearchParams();
  const requestedSongId = searchParams.get("song");
  const bookSongs = useMemo(() => songs.filter((song) => song.ownerId === ownerId), [songs, ownerId]);
  const selectedSong = !loading && !error && requestedSongId !== null
    ? bookSongs.find((song) => song.id === requestedSongId)
    : undefined;
  const showSearch = !selectedSong && (requestedSongId === null || !loading);
  const { design } = useBookDesign(ownerId, true);
  const client = useMemo(() => getPublicRequestClient(), []);
  // The route is keyed by ownerId. Never prefill the old site-wide nickname.
  const nameKey = LEGACY_NAME_KEY + ":" + ownerId;
  const [savedName, setSavedName] = useState(() => {
    try { return localStorage.getItem(nameKey) ?? ""; } catch { return ""; }
  });
  const [name, setName] = useState(savedName);
  const [legacyName, setLegacyName] = useState(() => {
    try { return localStorage.getItem(LEGACY_NAME_KEY) !== null; } catch { return false; }
  });
  const [storageNotice, setStorageNotice] = useState("");
  function changeSavedName(action: "save" | "forget" | "legacy") {
    try {
      if (action === "legacy") {
        localStorage.removeItem(LEGACY_NAME_KEY);
        setLegacyName(false);
        setStorageNotice("이 브라우저의 이전 공통 닉네임을 지웠어요.");
      } else if (action === "forget") {
        localStorage.removeItem(nameKey);
        if (name === savedName) setName("");
        setSavedName("");
        setStorageNotice("저장한 닉네임을 지웠어요. 이미 보낸 신청에는 영향이 없어요.");
      } else if (name.trim() && ownerId) {
        localStorage.setItem(nameKey, name.trim());
        setSavedName(name.trim());
        setStorageNotice("이 브라우저에서 이 노래책을 열면 자동으로 입력돼요.");
      }
    } catch {
      setStorageNotice("브라우저 저장소를 변경하지 못했어요. 저장 없이 신청할 수 있어요.");
    }
  }
  const [query, setQuery] = useState(() => searchParams.get("q") ?? "");
  const [sort, setSort] = useState<ReqSort>("title");
  const [shown, setShown] = useState(PAGE_SIZE);
  const [availableOnly, setAvailableOnly] = useState(false);
  const [ownerName, setOwnerName] = useState("");
  useEffect(() => {
    if (!ownerId || design.title) return;
    let current = true;
    void profileRepository.getDisplayName(ownerId).then((displayName) => {
      if (current && displayName) setOwnerName(displayName);
    }).catch(() => {});
    return () => { current = false; };
  }, [ownerId, design.title]);
  const [queue, setQueue] = useState<ViewerQueueState | null>(null);
  const [queueError, setQueueError] = useState(false);
  const [msg, setMsg] = useState<{ kind: "ok" | "error"; text: string } | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [sentIds, setSentIds] = useState<Set<string>>(new Set());
  const queueRequest = useRef<AbortController | null>(null);
  const busyRef = useRef(false); // 같은 순간의 중복 클릭 방지
  const honeypotRef = useRef<HTMLInputElement>(null);
  const nameRef = useRef<HTMLInputElement>(null);
  const searchRef = useRef<HTMLInputElement>(null);
  const focusSearch = useRef(false);

  useEffect(() => {
    if (!showSearch || !focusSearch.current) return;
    focusSearch.current = false;
    searchRef.current?.focus();
  }, [showSearch]);

  const bookStyle = {
    "--book-accent": design.accentColor,
    "--book-background": design.backgroundColor,
    "--book-surface": design.surfaceColor,
    "--book-text": design.textColor,
    ...getChromeCssVars(design.backgroundColor),
    ...getBookAppearance(design),
    color: "var(--book-chrome-text)",
  } as React.CSSProperties;

  const loadQueue = useCallback(async () => {
    if (!ownerId) return;
    queueRequest.current?.abort();
    const controller = new AbortController();
    queueRequest.current = controller;
    try {
      const latest = await client.getQueue(ownerId, controller.signal, true);
      if (controller.signal.aborted) return;
      setQueue(latest);
      setQueueError(false);
      if (latest.pendingSongIds) {
        const pending = new Set(latest.pendingSongIds);
        setSentIds((sent) => {
          const remaining = [...sent].filter((id) => pending.has(id));
          return remaining.length === sent.size ? sent : new Set(remaining);
        });
      }
    } catch {
      if (!controller.signal.aborted) setQueueError(true);
    } finally {
      if (controller === queueRequest.current) queueRequest.current = null;
    }
  }, [client, ownerId]);

  const snapshot = !queueError && queue?.snapshot?.book === ownerId ? queue?.snapshot : undefined;
  const refreshMs = viewerRefreshMs(snapshot);
  useEffect(() => {
    const first = window.setTimeout(() => { if (!document.hidden) void loadQueue(); }, 0);
    return () => {
      window.clearTimeout(first);
      queueRequest.current?.abort();
      queueRequest.current = null;
    };
  }, [loadQueue]);

  useEffect(() => {
    const refresh = () => {
      if (document.visibilityState === "visible" && !queueRequest.current) void loadQueue();
    };
    const id = window.setInterval(refresh, refreshMs);
    document.addEventListener("visibilitychange", refresh);
    return () => {
      document.removeEventListener("visibilitychange", refresh);
      window.clearInterval(id);
    };
  }, [loadQueue, refreshMs]);

  // 검색어가 없어도 전체 노래책을 보여준다. 검색 중에는 검색 관련도 순서를 유지하고, 목록 보기에서만 정렬을 적용한다.
  const chatMatches = useMemo(() => findChatRequestSongs(bookSongs, query), [bookSongs, query]);
  const matched = useMemo(() => {
    if (chatMatches !== null) return chatMatches;
    if (query.trim()) return searchSongs(bookSongs, query);
    const arr = [...bookSongs];
    if (sort === "title") arr.sort((a, b) => a.title.localeCompare(b.title, "ko"));
    else if (sort === "artist") arr.sort((a, b) => a.artist.localeCompare(b.artist, "ko") || a.title.localeCompare(b.title, "ko"));
    else arr.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    return arr;
  }, [bookSongs, chatMatches, query, sort]);
  const statusOf = useMemo(() => songQueueStatus(queue), [queue]);
  const closed = queue !== null && !queue.accepting;
  const available = availableOnly ? matched.filter((s) => !statusOf(s) && !sentIds.has(s.id)) : matched;
  const results = selectedSong ? [selectedSong] : available.slice(0, shown);
  const cover = coverImage(design.brand.banner, isStageBackdrop(design.backdrop) ? design.backdrop : undefined);
  const bookTitle = design.title || (ownerName ? ownerName + "의 노래책" : "노래책");
  const backSearch = query.trim() ? "?" + new URLSearchParams({ q: query }) : "";

  function clearSelectedSong() {
    const next = new URLSearchParams(searchParams);
    next.delete("song");
    focusSearch.current = true;
    setSearchParams(next, { replace: true });
    setMsg(null);
  }

  async function request(song: Song) {
    if (busyRef.current || !queue || queueError || closed) return;
    const trimmed = name.replace(/\s+/g, " ").trim();
    if (!trimmed) {
      setMsg({ kind: "error", text: "먼저 신청자 이름(닉네임)을 입력해주세요." });
      nameRef.current?.focus();
      return;
    }
    if (!ownerId) return;
    busyRef.current = true;
    setBusyId(song.id);
    setMsg(null);
    let result: SubmitResult;
    try {
      result = await client.submit({ bookId: ownerId, songId: song.id, name: trimmed, website: honeypotRef.current?.value ?? "" } as Parameters<typeof client.submit>[0]);
    } catch {
      setMsg({ kind: "error", text: "접수 결과를 확인하지 못했어요. 대기열을 새로고침해 주세요." });
      void loadQueue();
      return;
    } finally {
      busyRef.current = false;
      setBusyId(null);
    }
    if (result.ok) {
      setSentIds((s) => new Set(s).add(song.id));
      setMsg({ kind: "ok", text: `"${song.title}" 신청을 보냈어요. 방송인이 승인하면 대기열에 올라가요.` });
      void loadQueue();
    } else {
      setMsg({ kind: "error", text: result.message });
      void loadQueue();
    }
  }

  return (
    <main className="viewer-room book-focus min-h-screen px-4 py-7 sm:px-8" style={bookStyle} data-testid="request-page">
      <div className="mx-auto max-w-6xl">
        <nav className="mb-6 flex items-center gap-2 text-sm" aria-label="노래책 탐색">
          <Link to="/" className="inline-flex shrink-0 items-center gap-1"><ChevronLeft size={16} />노래책 선택</Link>
          <span aria-hidden> / </span>
          <Link to={`/books/${ownerId}${backSearch}`} className="truncate">{bookTitle}</Link>
        </nav>
        <header className="viewer-intro mb-5" style={finishStyle(signatureFor(design)?.finish,design.accentColor)}>
          {cover && <img className="viewer-cover" src={cover} alt=""/>}
          <div className="viewer-identity">
            {design.brand.avatar && <img src={design.brand.avatar} alt=""/>}
            <strong>{bookTitle}</strong>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <h1 className="text-2xl font-bold tracking-tight sm:text-3xl">신청곡 보내기</h1>
            <span className="viewer-state" role="status" data-open={queue?.accepting && !queueError}>
              {queueError ? "접수 상태 미확인" : !queue ? "접수 확인 중" : closed ? "접수 마감" : "접수 중"}
            </span>
          </div>
          <p className="viewer-muted mt-2 text-sm leading-relaxed">
            {queueError ? <button type="button" className="underline" onClick={() => void loadQueue()}>접수 상태를 불러오지 못했어요. 다시 시도</button>
              : closed ? <span data-testid="request-closed">지금은 신청을 받지 않아요. 접수가 열리면 신청할 수 있어요.</span>
              : "로그인 없이 신청할 수 있어요. 방송인이 승인하면 대기열에 올라가요."}
          </p>

        </header>
        {ownerId && (queue || queueError) && <LivePoll snapshot={snapshot} key={ownerId} mode="viewer" book={ownerId}/>}
        <div className="viewer-grid">
          <section className="viewer-catalog min-w-0" aria-label="신청곡 선택">
            <div className="viewer-panel mb-5 p-4 sm:p-5">
              <div className="grid items-center gap-3 sm:grid-cols-[1fr_minmax(11rem,45%)]">
                <div>
                  <label className="font-semibold" htmlFor="req-name">신청자 닉네임</label>
                  <p className="viewer-muted mt-1 text-xs leading-relaxed" id="name-note">닉네임은 방송인 관리 화면과 방송에 표시될 수 있어요. 공개 대기열에는 표시되지 않아요. <Link to="/privacy" className="underline">개인정보처리방침</Link></p>
                </div>
                <input autoComplete="off" id="req-name" ref={nameRef} data-testid="request-name" value={name} maxLength={NAME_MAX}
                  aria-describedby="name-note" onChange={(e) => { setName(e.target.value); setStorageNotice(""); }} placeholder="방송에 표시할 이름"
                  className="book-input viewer-name w-full rounded-xl border px-4 py-3 text-sm" />
              </div>
              {(name.trim() || savedName || legacyName) && <div className="mt-2 flex flex-wrap gap-x-4 text-sm">
                <button type="button" className="min-h-10 underline disabled:opacity-60"
                  disabled={!name.trim() || name.trim() === savedName} onClick={() => changeSavedName("save")}>
                  {savedName && savedName === name.trim() ? "이 노래책에 저장됨" : "이 기기에서 이 노래책에만 저장"}
                </button>
                {savedName && <button type="button" className="min-h-10 underline" onClick={() => changeSavedName("forget")}>저장한 닉네임 지우기</button>}
                {legacyName && <button type="button" className="min-h-10 underline" onClick={() => changeSavedName("legacy")}>이전 공통 닉네임 지우기</button>}
              </div>}
              <p role="status" className="viewer-muted text-xs">{storageNotice}</p>
              <input ref={honeypotRef} name="website" tabIndex={-1} autoComplete="off" aria-hidden="true" data-testid="request-website"
                style={{ position: "absolute", left: "-9999px", width: 1, height: 1, opacity: 0 }} />
            </div>

            {requestedSongId !== null && !loading && !error && !selectedSong && (
              <p role="status" className="viewer-muted mb-3 text-sm">이 노래책에서 신청할 곡을 찾지 못했어요. 다른 곡을 검색해 주세요.</p>
            )}
            {selectedSong && (
              <div className="flex flex-wrap items-center justify-between gap-3">
                <h2 className="font-semibold">신청할 곡</h2>
                <button type="button" onClick={clearSelectedSong} className="min-h-11 px-2 text-sm underline">다른 곡 찾기</button>
              </div>
            )}
            {showSearch && (
              <>
                <QuickSearch inputRef={searchRef} value={query} testId="request-search" label="곡 제목, 가수, 초성 검색"
                  onChange={(value) => { if (value !== query) { setQuery(value); setShown(PAGE_SIZE); } }} />
                <div className="my-3 flex flex-wrap items-center justify-between gap-2 text-[13px]">
                  {!query.trim() ? (
                    <div className="viewer-sort flex gap-1" role="group" aria-label="정렬">
                      {SORTS.map((o) => (
                        <button key={o.id} type="button" data-testid={`request-sort-${o.id}`} aria-pressed={sort === o.id}
                          onClick={() => { setSort(o.id); setShown(PAGE_SIZE); }}>{o.label}</button>
                      ))}
                    </div>
                  ) : <p role="status">검색 결과 <strong>{available.length}곡</strong></p>}
                  <label className="flex min-h-9 cursor-pointer items-center gap-2">
                    <input type="checkbox" checked={availableOnly} onChange={(e) => { setAvailableOnly(e.target.checked); setShown(PAGE_SIZE); }} />
                    이미 신청된 곡 숨기기
                  </label>
                </div>
                {!loading && !error && chatMatches !== null && chatMatches.length > 1 && (
                  <p role="status" className="viewer-muted mb-3 text-sm">일치하는 곡이 여러 개예요. 가수와 버전을 확인해 주세요.</p>
                )}
              </>
            )}

            <div aria-live="polite" data-testid="request-message" className="viewer-feedback">
              {msg && (
                <div className="viewer-panel mb-3 flex items-center gap-2 p-3 text-sm">
                  {msg.kind === "ok" ? <Check size={17} className="shrink-0" /> : <span aria-hidden>!</span>}
                  <span className="min-w-0 flex-1 break-words">{msg.text}</span>
                  <button aria-label="안내 닫기" className="p-2" onClick={() => setMsg(null)}><X size={16} /></button>
                </div>
              )}
            </div>
            <ul aria-label={selectedSong ? "선택한 곡" : "검색 결과"} data-testid="request-results" className="viewer-list viewer-panel">
              {loading && <li>노래책을 불러오는 중…</li>}
              {!loading && error && <li role="alert">노래책을 불러오지 못했어요. 잠시 후 다시 시도해 주세요.</li>}
              {!loading && !error && !results.length && (
                <li>{availableOnly && matched.length ? "모두 신청된 곡이에요. 숨기기를 해제하면 다시 볼 수 있어요."
                  : query.trim() ? "검색 결과가 없어요. 제목 일부나 가수 이름으로 찾아보세요." : "노래책에 곡이 아직 없어요."}</li>
              )}
              {!loading && !error && results.map((s, index) => {
                const status = statusOf(s) ?? (sentIds.has(s.id) ? "pending" : "open");
                return (
                  <li key={s.id} data-testid="request-result">
                    <span className="viewer-number hidden sm:inline" aria-hidden>{String(index + 1).padStart(2, "0")}</span>
                    <div className="min-w-0 flex-1">
                      <strong className="block break-words text-[15px]">{s.title}</strong>
                      <p className="viewer-muted mt-0.5 break-words text-[13px]">{s.artist}</p>
                    </div>
                    <button type="button" data-testid="request-submit" data-state={status}
                      disabled={!queue || queueError || closed || busyId !== null || status !== "open"} onClick={() => void request(s)}
                      className="viewer-send" title={s.title + " · " + s.artist}>
                      {busyId === s.id ? "보내는 중…" : status === "playing" ? "재생 중" : status === "queued" ? "대기열에 있음"
                        : status === "pending" ? "확인 대기 중" : queueError ? "상태 미확인" : !queue ? "확인 중" : closed ? "접수 마감" : <><Send size={15} aria-hidden />신청</>}
                      <span className="sr-only"> · {s.title} / {s.artist}</span>
                    </button>
                  </li>
                );
              })}
            </ul>
            {!loading && !error && !selectedSong && available.length > 0 && (
              <div className="viewer-muted mt-4 text-center text-sm" data-testid="request-count">
                {available.length}곡 중 {results.length}곡 표시
                {results.length < available.length && (
                  <button type="button" data-testid="request-more" onClick={() => setShown((n) => n + PAGE_SIZE)}
                    className="viewer-panel ml-3 min-h-10 px-4">더 보기</button>
                )}
              </div>
            )}
          </section>

          <ViewerQueue design={design} queue={queue} error={queueError} refresh={() => void loadQueue()}/>
        </div>
      </div>
    </main>
  );
}
