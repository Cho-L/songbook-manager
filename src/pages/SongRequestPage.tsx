import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useParams, useSearchParams } from "react-router-dom";
import { Send } from "lucide-react";
import type { Song } from "../types/song";
import { useBookDesign } from "../hooks/useBookDesign";
import { getBookAppearance } from "../utils/bookAppearance";
import { getChromeCssVars, hasLowTextContrast } from "../utils/color";
import { findChatRequestSongs, searchSongs } from "../utils/search";
import { useImeSafeInput } from "../hooks/useImeSafeInput";
import { getPublicRequestClient, type SubmitResult } from "../services/songRequestRepository";
import { NAME_MAX, type PublicQueue } from "../utils/songRequest";

const NAME_KEY = "songbook:requester-name";
const PAGE_SIZE = 30;
type ReqSort = "title" | "artist" | "recent";
const SORTS: { id: ReqSort; label: string }[] = [
  { id: "title", label: "제목순" },
  { id: "artist", label: "가수순" },
  { id: "recent", label: "최근 추가" },
];
const POLL_MS = 10000;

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
  const { design } = useBookDesign(ownerId);
  const client = useMemo(() => getPublicRequestClient(), []);
  const [name, setName] = useState(() => {
    try {
      return localStorage.getItem(NAME_KEY) ?? "";
    } catch {
      return "";
    }
  });
  const [query, setQuery] = useState(() => searchParams.get("q") ?? "");
  const [sort, setSort] = useState<ReqSort>("title");
  const [shown, setShown] = useState(PAGE_SIZE);
  const search = useImeSafeInput(query, (v) => {
    setQuery(v);
    setShown(PAGE_SIZE);
  });
  const [queue, setQueue] = useState<PublicQueue | null>(null);
  const [queueError, setQueueError] = useState(false);
  const [msg, setMsg] = useState<{ kind: "ok" | "error"; text: string } | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [sentIds, setSentIds] = useState<Set<string>>(new Set());
  const queueRequest = useRef(0);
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
    color: design.textColor,
  } as React.CSSProperties;

  const loadQueue = useCallback(async () => {
    if (!ownerId) return;
    const requestId = ++queueRequest.current;
    try {
      const latest = await client.getQueue(ownerId);
      if (requestId !== queueRequest.current) return;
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
      if (requestId === queueRequest.current) setQueueError(true);
    }
  }, [client, ownerId]);

  useEffect(() => {
    const first = window.setTimeout(() => void loadQueue(), 0);
    const id = window.setInterval(() => {
      if (document.visibilityState === "visible") void loadQueue();
    }, POLL_MS);
    return () => {
      ++queueRequest.current;
      window.clearTimeout(first);
      window.clearInterval(id);
    };
  }, [loadQueue]);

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
  const results = selectedSong ? [selectedSong] : matched.slice(0, shown);
  // 곡별 신청 상태: songId 가 있으면 그것으로, 없는 옛 서버 응답이면 제목+가수로 맞춘다
  const statusOf = useMemo(() => {
    const byId = new Map<string, "playing" | "queued">();
    const byText = new Map<string, "playing" | "queued">();
    for (const q of queue?.queue ?? []) {
      const st = q.status === "playing" ? "playing" : "queued";
      if (q.songId) byId.set(q.songId, st);
      else byText.set(`${q.title}\u0000${q.artist}`, st);
    }
    const pend = new Set(queue?.pendingSongIds ?? []);
    return (s: Song): "playing" | "queued" | "pending" | null =>
      byId.get(s.id) ?? byText.get(`${s.title}\u0000${s.artist}`) ?? (pend.has(s.id) ? "pending" : null);
  }, [queue]);
  const closed = queue !== null && !queue.accepting;

  function clearSelectedSong() {
    const next = new URLSearchParams(searchParams);
    next.delete("song");
    focusSearch.current = true;
    setSearchParams(next, { replace: true });
    setMsg(null);
  }

  async function request(song: Song) {
    if (busyRef.current) return;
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
    } finally {
      busyRef.current = false;
      setBusyId(null);
    }
    if (result.ok) {
      try {
        localStorage.setItem(NAME_KEY, trimmed);
      } catch {
        /* 저장 실패는 무시 */
      }
      setSentIds((s) => new Set(s).add(song.id));
      setMsg({ kind: "ok", text: `"${song.title}" 신청했어요! 방장이 확인하면 대기열에 올라가요.` });
      void loadQueue();
    } else {
      setMsg({ kind: "error", text: result.message });
      void loadQueue();
    }
  }

  const muted = { color: "var(--book-chrome-muted, rgba(255,255,255,0.55))" } as const;
  const box = { backgroundColor: "var(--book-chrome-surface, rgba(255,255,255,0.05))", borderColor: "var(--book-chrome-border, rgba(255,255,255,0.12))" } as const;
  const requestButtonText = hasLowTextContrast("#000000", design.accentColor) ? "#ffffff" : "#000000";

  return (
    <div className="book-focus max-w-md lg:max-w-2xl mx-auto pb-16 min-h-screen px-5 pt-6" style={bookStyle} data-testid="request-page">
      <h1 className="text-xl font-semibold mb-1">🎤 신청곡 보내기</h1>
      <p className="text-[13px] mb-5" style={muted}>
        {selectedSong
          ? "아래 곡을 확인한 뒤 신청해 주세요. 방장이 확인하면 대기열에 올라가요."
          : "부르고 싶은 곡을 찾아서 신청하면, 방장이 확인한 뒤 대기열에 올려요. 로그인은 필요 없어요."}
      </p>

      {closed && (
        <div role="status" data-testid="request-closed" className="rounded-xl border px-4 py-3 text-[13.5px] mb-4" style={box}>
          지금은 신청곡을 받지 않고 있어요. 방장이 접수를 열면 신청할 수 있어요.
        </div>
      )}

      <label className="block text-[12.5px] font-medium mb-1" htmlFor="req-name" style={muted}>
        신청자 이름 (닉네임)
      </label>
      <input
        id="req-name"
        ref={nameRef}
        data-testid="request-name"
        value={name}
        maxLength={NAME_MAX}
        onChange={(e) => setName(e.target.value)}
        placeholder="화면에 표시될 이름"
        className="book-input w-full rounded-lg border px-3 py-2.5 text-[14px] outline-none mb-4"
        style={{ ...box, color: "var(--book-text, #fff)" }}
      />
      {/* 허니팟: 사람에게는 보이지 않고, 자동 입력 봇만 채운다 */}
      <input ref={honeypotRef} name="website" tabIndex={-1} autoComplete="off" aria-hidden="true" data-testid="request-website" style={{ position: "absolute", left: "-9999px", width: 1, height: 1, opacity: 0 }} />

      {requestedSongId !== null && !loading && !error && !selectedSong && (
        <p role="status" className="mb-3 text-[13px]" style={muted}>
          이 노래책에서 신청할 곡을 찾지 못했어요. 다른 곡을 검색해 주세요.
        </p>
      )}

      {selectedSong && (
        <div className="flex flex-wrap items-center justify-between gap-x-3">
          <h2 className="text-[15px] font-semibold">신청할 곡</h2>
          <button type="button" onClick={clearSelectedSong} className="min-h-11 rounded-lg px-2 text-sm underline underline-offset-4" style={muted}>
            다른 곡 찾기
          </button>
        </div>
      )}

      {showSearch && (
        <>
          <label className="block text-[12.5px] font-medium mb-1" htmlFor="req-search" style={muted}>
            곡 검색 (제목 · 가수)
          </label>
          <input
            id="req-search"
            ref={searchRef}
            data-testid="request-search"
            type="search"
            value={search.value}
            {...search.inputProps}
            enterKeyHint="search"
            autoComplete="off"
            placeholder="예: 꽃길 / 김세정"
            className="book-input w-full rounded-lg border px-3 py-2.5 text-[14px] outline-none"
            style={{ ...box, color: "var(--book-text, #fff)" }}
          />

          {!loading && !error && chatMatches !== null && chatMatches.length > 1 && (
            <p role="status" className="mt-2 text-[13px]" style={muted}>
              일치하는 곡이 여러 개예요. 버전과 가수명을 확인하고 신청할 곡을 골라 주세요.
            </p>
          )}

          {!query.trim() && (
            <div className="flex gap-1.5 mt-2" role="group" aria-label="정렬">
              {SORTS.map((o) => (
                <button
                  key={o.id}
                  type="button"
                  data-testid={`request-sort-${o.id}`}
                  aria-pressed={sort === o.id}
                  onClick={() => {
                    setSort(o.id);
                    setShown(PAGE_SIZE);
                  }}
                  className="rounded-full border px-3 min-h-[32px] text-[12.5px]"
                  style={sort === o.id ? { backgroundColor: "var(--book-accent, #fbbf24)", color: "#14161F", borderColor: "transparent" } : box}
                >
                  {o.label}
                </button>
              ))}
            </div>
          )}
        </>
      )}

      <div aria-live="polite" className="min-h-[24px] mt-2 text-[13px]" data-testid="request-message" style={msg ? { color: msg.kind === "ok" ? "#22c55e" : "#f87171" } : undefined}>
        {msg?.text}
      </div>

      <ul className="flex flex-col gap-2 mt-2" aria-label={selectedSong ? "선택한 곡" : "검색 결과"} data-testid="request-results">
        {loading && <li className="text-[13px]" style={muted}>노래책을 불러오는 중…</li>}
        {!loading && error && <li role="status" className="text-[13px]" style={muted}>노래책을 불러오지 못했어요. 잠시 후 다시 시도해 주세요.</li>}
        {!loading && !error && results.length === 0 && (query.trim() ? <li className="text-[13px]" style={muted}>검색 결과가 없어요. 노래책에 있는 곡만 신청할 수 있어요.</li> : <li className="text-[13px]" style={muted}>노래책에 곡이 아직 없어요.</li>)}
        {!loading && !error && results.map((s) => {
          const st = statusOf(s);
          const inQueue = st === "queued" || st === "playing";
          const sent = sentIds.has(s.id) || st === "pending";
          return (
            <li key={s.id} className="flex items-center gap-3 rounded-xl border px-3 py-2.5" style={box} data-testid="request-result">
              <div className="min-w-0 flex-1">
                <div className={`text-[14px] font-medium ${selectedSong ? "[overflow-wrap:anywhere]" : "truncate"}`}>{s.title}</div>
                <div className={`text-[12px] ${selectedSong ? "[overflow-wrap:anywhere]" : "truncate"}`} style={muted}>{s.artist}</div>
              </div>
              <button
                type="button"
                data-testid="request-submit"
                data-state={st ?? (sentIds.has(s.id) ? "pending" : "open")}
                disabled={closed || busyId !== null || inQueue || sent}
                onClick={() => void request(s)}
                className="shrink-0 inline-flex items-center gap-1.5 rounded-lg px-3 min-h-11 text-[13px] font-semibold disabled:opacity-40"
                style={{ backgroundColor: "var(--book-accent, #fbbf24)", color: requestButtonText }}
              >
                <Send className="h-3.5 w-3.5" aria-hidden="true" />
                {busyId === s.id ? "보내는 중…" : st === "playing" ? "재생 중" : inQueue ? "대기열에 있음" : sent ? "확인 대기 중" : "신청"}
              </button>
            </li>
          );
        })}
      </ul>
      {!loading && !error && !selectedSong && matched.length > 0 && (
        <div className="mt-3 text-center text-[12.5px]" style={muted} data-testid="request-count">
          {matched.length}곡 중 {results.length}곡 표시
          {results.length < matched.length && (
            <button
              type="button"
              data-testid="request-more"
              onClick={() => setShown((n) => n + PAGE_SIZE)}
              className="ml-3 rounded-lg border px-3 min-h-[36px] font-medium"
              style={box}
            >
              더 보기
            </button>
          )}
        </div>
      )}

      <section className="mt-8" aria-labelledby="queue-h">
        <h2 id="queue-h" className="text-[15px] font-semibold mb-2">
          지금 대기열 {queue && queue.pendingCount > 0 && <span className="text-[12px] font-normal" style={muted}>· 확인 대기 {queue.pendingCount}곡</span>}
        </h2>
        {queueError && <p className="text-[12.5px]" style={muted}>대기열을 불러오지 못했어요.</p>}
        {queue && queue.queue.length === 0 && !queueError && <p className="text-[13px]" style={muted} data-testid="queue-empty">아직 대기열이 비어 있어요.</p>}
        <ol className="flex flex-col gap-1.5" data-testid="public-queue">
          {queue?.queue.map((q) => (
            <li key={q.id} className="rounded-lg border px-3 py-2 text-[13.5px] flex items-baseline gap-2" style={box}>
              <span aria-hidden="true">{q.status === "playing" ? "▶" : "•"}</span>
              <span className="min-w-0 flex-1 truncate">
                <b>{q.title}</b> <span style={muted}>{q.artist}</span>
              </span>
              <span className="text-[12px] shrink-0" style={muted}>🙋 {q.requesterName}</span>
            </li>
          ))}
        </ol>
      </section>
      <a className="mt-6 block text-center text-sm underline underline-offset-4" href="/privacy/soop" target="_blank" rel="noreferrer">
        SOOP 채팅 신청곡 개인정보 처리방침
      </a>
    </div>
  );
}
