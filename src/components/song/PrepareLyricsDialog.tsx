import { useEffect, useMemo, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { X } from "lucide-react";
import type { Song } from "../../types/song";
import { songRepository } from "../../services/songRepository";
import { findSongLyrics } from "../../hooks/useAutoLyrics";
import { describeLyricsError, isAbort } from "../../lyrics/errors";
import { readEntry, writeEntry } from "../../lyrics/cache";
import { parseLrc } from "../../lyrics/lrc";
import { confirmedTitleAlias, entryReadiness, prepareSongs, songLyricsQuery, songReadiness, type LyricsReadiness, type PrepareStop } from "../../lyrics/prepareBook";
import type { ScoredCandidate } from "../../lyrics/types";
import "./PasteSongsDialog.css";
import "./PrepareLyricsDialog.css";

type State = LyricsReadiness | "failed";
/** 2026-12-25 실제 노래책 61곡을 잰 값. 대부분 1초 안팎이고 못 찾는 곡이 10~20초 걸린다. */
const SECONDS_PER_SONG = 5;

const STOP_TEXT: Record<PrepareStop, string> = {
  finished: "다 찾아봤어요.",
  stopped: "멈췄어요. 찾은 결과는 남아 있어서 이어서 할 수 있어요.",
  service: "가사 서비스가 잠시 응답하지 않아 멈췄어요. 몇 분 뒤에 이어서 해 주세요.",
  storage: "이 브라우저의 저장 공간이 부족해서 멈췄어요. 여기까지 찾은 결과는 남아 있어요.",
};

function stored(songId: string, createdAt: number) {
  return readEntry(songId)?.createdAt === createdAt;
}

export function PrepareLyricsDialog({ songs, onClose }: { songs: Song[]; onClose: (changed: boolean) => void }) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const running = useRef<AbortController | null>(null);
  const changed = useRef(false);
  const pools = useRef(new Map<string, ScoredCandidate[]>());
  const [states, setStates] = useState(() => new Map<string, State>(songs.map((song) => [song.id, songReadiness(song)])));
  const [current, setCurrent] = useState<string | null>(null);
  const [ended, setEnded] = useState<PrepareStop | null>(null);
  const [message, setMessage] = useState("");

  useEffect(() => {
    dialogRef.current?.showModal();
    return () => running.current?.abort();
  }, []);

  const groups = useMemo(() => {
    const of = (...wanted: State[]) => songs.filter((song) => wanted.includes(states.get(song.id) ?? "todo"));
    return { ready: of("ready"), partial: of("partial"), untimed: of("untimed"), choose: of("choose"), missing: of("missing"), left: of("todo", "failed") };
  }, [songs, states]);
  const mark = (song: Song, state: State) => setStates((previous) => new Map(previous).set(song.id, state));
  const minutes = Math.max(1, Math.round(groups.left.length * SECONDS_PER_SONG / 60));
  const done = songs.length - groups.left.length;

  async function start() {
    if (running.current) return;
    const controller = new AbortController();
    running.current = controller;
    setEnded(null);
    setMessage("");
    const result = await prepareSongs(groups.left, async (song, signal) => {
      setCurrent(song.title);
      const { entry, pool } = await findSongLyrics(songLyricsQuery(song), { signal });
      if (!signal.aborted) {
        if (entry.outcome === "needs-choice") pools.current.set(song.id, pool);
        writeEntry(entry);
      }
      return { entry, stored: signal.aborted || stored(song.id, entry.createdAt) };
    }, mark, controller.signal);
    if (running.current !== controller) return;
    running.current = null;
    setCurrent(null);
    setEnded(result);
  }

  async function load(song: Song): Promise<ScoredCandidate[]> {
    const ids = readEntry(song.id)?.options?.map((option) => option.id);
    const pool = pools.current.get(song.id) ?? (await findSongLyrics(songLyricsQuery(song), {})).pool;
    pools.current.set(song.id, pool);
    return ids ? pool.filter((candidate) => ids.includes(candidate.id)) : pool.slice(0, 8);
  }

  async function choose(song: Song, candidate: ScoredCandidate) {
    const { entry } = await findSongLyrics(songLyricsQuery(song), { candidateId: candidate.id, pool: pools.current.get(song.id) });
    writeEntry(entry);
    if (!stored(song.id, entry.createdAt)) throw new Error(STOP_TEXT.storage);
    const alias = confirmedTitleAlias(song, candidate);
    let note = "이 브라우저에 저장했어요.";
    if (alias) {
      try {
        if (!await songRepository.addTitleAlias(song.id, alias)) throw new Error("full");
        changed.current = true;
        note = `다른 제목 ‘${alias}’도 곡에 저장해서 다른 기기에서도 찾아요.`;
      } catch {
        note = "이 브라우저에는 저장했지만 곡 정보에는 저장하지 못했어요. 다른 기기에서는 다시 골라야 해요.";
      }
    }
    mark(song, entryReadiness(entry));
    setMessage(`${song.title} — ${note}`);
  }

  function close() {
    running.current?.abort();
    onClose(changed.current);
  }

  return (
    <dialog ref={dialogRef} className="paste-songs prepare-lyrics" aria-labelledby="prepare-lyrics-title"
      onCancel={(event) => { event.preventDefault(); close(); }}>
      <header>
        <h2 id="prepare-lyrics-title">가사 미리 찾기</h2>
        <button type="button" className="paste-close" aria-label="닫기" onClick={close}><X size={20} aria-hidden /></button>
      </header>
      <div className="paste-body">
        <p>방송 전에 싱크 가사를 미리 찾아둬요. 찾은 가사는 이 브라우저에만 보관해요.</p>
        <div className="prepare-count">
          <p><strong>{groups.ready.length}</strong> / {songs.length}곡 전체 싱크</p>
          <progress max={songs.length || 1} value={done} aria-label="찾아본 곡" />
          <p className="prepare-detail">
            {[groups.partial.length && `일부 싱크 ${groups.partial.length}`, groups.choose.length && `골라야 함 ${groups.choose.length}`, groups.untimed.length && `싱크 없음 ${groups.untimed.length}`,
              groups.missing.length && `못 찾음 ${groups.missing.length}`, groups.left.length && `아직 ${groups.left.length}`].filter(Boolean).join(" · ") || "모든 곡이 준비됐어요."}
          </p>
        </div>
        <p role="status" className="prepare-status">
          {current ? `찾는 중 · ${current}` : ended ? STOP_TEXT[ended] : groups.left.length ? `${groups.left.length}곡을 찾는 데 약 ${minutes}분 걸려요. 이 탭을 켜 두세요.` : ""}
        </p>
        {message && <p className="prepare-message" role="status">{message}</p>}
        {groups.choose.length > 0 && (
          <section aria-label="골라야 하는 곡">
            <h3>골라야 하는 곡 {groups.choose.length}</h3>
            <ul className="prepare-list">
              {groups.choose.map((song) => <ChooseRow key={song.id} song={song} load={load} choose={choose} />)}
            </ul>
          </section>
        )}
        {groups.partial.length + groups.missing.length + groups.untimed.length > 0 && (
          <details className="prepare-more">
            <summary>가사 확인이 필요한 곡 {groups.partial.length + groups.missing.length + groups.untimed.length}</summary>
            <ul className="prepare-list">
              {[...groups.partial, ...groups.untimed, ...groups.missing].map((song) => (
                <li key={song.id}><Link to={`/books/${song.ownerId}/songs/${song.id}/edit`}>
                  <span>{song.title}<small>{song.artist}</small></span><span>{states.get(song.id) === "partial" ? "일부 싱크" : states.get(song.id) === "untimed" ? "싱크 없음" : "못 찾음"}</span>
                </Link></li>
              ))}
            </ul>
          </details>
        )}
      </div>
      <footer>
        <button type="button" onClick={close}>닫기</button>
        {current !== null
          ? <button type="button" className="paste-add" onClick={() => running.current?.abort()}>멈추기</button>
          : <button type="button" className="paste-add" disabled={!groups.left.length} onClick={() => void start()}>
            {!groups.left.length ? "찾을 곡 없음" : ended ? `이어서 ${groups.left.length}곡 찾기` : `${groups.left.length}곡 찾기`}
          </button>}
      </footer>
    </dialog>
  );
}

function ChooseRow({ song, load, choose }: { song: Song; load: (song: Song) => Promise<ScoredCandidate[]>; choose: (song: Song, candidate: ScoredCandidate) => Promise<void> }) {
  const [list, setList] = useState<ScoredCandidate[] | null>(null);
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const otherArtist = readEntry(song.id)?.otherArtistOnly;

  async function attempt(work: () => Promise<void>) {
    setBusy(true);
    setError("");
    try { await work(); }
    catch (e) { if (!isAbort(e)) setError(e instanceof Error && e.message === STOP_TEXT.storage ? e.message : describeLyricsError(e)); }
    finally { setBusy(false); }
  }
  function toggle() {
    setOpen(!open);
    if (!open && !list && !busy) void attempt(async () => setList(await load(song)));
  }

  return (
    <li>
      <button type="button" className="prepare-song" aria-expanded={open} onClick={toggle}>
        <span>{song.title}<small>{song.artist}</small></span><span>{open ? "접기" : "고르기"}</span>
      </button>
      {open && (
        <div className="prepare-options">
          {otherArtist && <p>제목이 같은 다른 가수의 곡만 있어요. 맞는 곡이 없으면 넘어가세요.</p>}
          {busy && !list && <p role="status">후보를 불러오고 있어요.</p>}
          {error && <p role="alert">{error}</p>}
          {list?.length === 0 && <p>지금은 후보를 불러오지 못했어요.</p>}
          {list?.map((candidate) => {
            const lines = (candidate.syncedLyrics ? parseLrc(candidate.syncedLyrics).map((line) => line.text) : (candidate.plainLyrics ?? "").split("\n")).filter((line) => line.trim());
            const seconds = Math.round(candidate.duration ?? 0);
            return (
              <div key={candidate.id} className="prepare-option">
                <p><strong>{candidate.title}</strong><small>{[candidate.artist, seconds && `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`,
                  candidate.syncedLyrics ? "싱크 있음" : "싱크 없음"].filter(Boolean).join(" · ")}</small></p>
                <p className="prepare-lines">{lines.slice(0, 3).join(" / ")}</p>
                <button type="button" disabled={busy} onClick={() => void attempt(() => choose(song, candidate))}>이 곡이 맞아요</button>
              </div>
            );
          })}
        </div>
      )}
    </li>
  );
}
