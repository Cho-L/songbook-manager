import { useCallback, useEffect, useRef, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { notify } from "../ui/feedback";
import { playlistRepository } from "../../services/playlistRepository";
import { getAdminRequestRepository } from "../../services/songRequestRepository";
import type { Playlist } from "../../types/playlist";
import type { Song } from "../../types/song";
import { clearConcertRecovery, concertRecoveryKey, readConcertRecovery, type ConcertRecovery } from "../../utils/concertRecovery";

async function inspect(bookId: string, checkpoint: ConcertRecovery) {
  const [request, entries] = await Promise.all([
    getAdminRequestRepository().get(checkpoint.requestId),
    playlistRepository.listSongEntries(checkpoint.playlistId),
  ]);
  return {
    needsReview: request?.bookId === bookId && request.songId === checkpoint.songId && request.status === "playing",
    nextAvailable: entries.some((entry) => entry.songId === checkpoint.nextSongId),
  };
}

interface Props {
  bookId: string;
  songs: Song[];
  playlists: Playlist[] | null;
}

export function ConcertRecoveryPanel({ bookId, songs, playlists }: Props) {
  const navigate = useNavigate();
  const [checkpoint, setCheckpoint] = useState(() => readConcertRecovery(bookId));
  const [status, setStatus] = useState<{ id: string; result: Awaited<ReturnType<typeof inspect>> | null } | null>(null);
  const [checking, setChecking] = useState(false);
  const [opening, setOpening] = useState(false);
  const refreshVersion = useRef(0);

  useEffect(() => {
    function sync(event: StorageEvent) {
      if (event.key === concertRecoveryKey(bookId) || event.key === null) setCheckpoint(readConcertRecovery(bookId));
    }
    window.addEventListener("storage", sync);
    return () => window.removeEventListener("storage", sync);
  }, [bookId]);

  const refresh = useCallback(() => {
    if (!checkpoint) return;
    const version = ++refreshVersion.current;
    setChecking(true);
    void inspect(bookId, checkpoint).then(
      (result) => { if (version === refreshVersion.current) setStatus({ id: checkpoint.id, result }); },
      () => { if (version === refreshVersion.current) setStatus({ id: checkpoint.id, result: null }); },
    ).finally(() => { if (version === refreshVersion.current) setChecking(false); });
  }, [bookId, checkpoint]);

  useEffect(() => {
    if (!checkpoint) return;
    let cancelled = false;
    const first = window.setTimeout(() => {
      if (!cancelled) refresh();
    }, 0);
    window.addEventListener("focus", refresh);
    return () => {
      cancelled = true;
      refreshVersion.current += 1;
      window.clearTimeout(first);
      window.removeEventListener("focus", refresh);
    };
  }, [checkpoint, refresh]);

  if (!checkpoint) return null;
  const current = checkpoint;
  const result = status?.id === current.id ? status : undefined;
  const addressedBook = `/books/${encodeURIComponent(bookId)}`;
  const playlist = playlists?.find((item) => item.id === current.playlistId);
  const nextSong = songs.find((item) => item.ownerId === bookId && item.id === current.nextSongId);
  const requestSong = songs.find((item) => item.ownerId === bookId && item.id === current.songId);
  const canOpen = Boolean(result?.result?.nextAvailable && !result.result.needsReview && nextSong && playlist);

  async function continueConcert() {
    if (opening || !canOpen || !nextSong) return;
    setOpening(true);
    try {
      if (readConcertRecovery(bookId)?.id !== current.id) {
        setCheckpoint(readConcertRecovery(bookId));
        return;
      }
      const latest = await inspect(bookId, current);
      if (readConcertRecovery(bookId)?.id !== current.id) {
        setCheckpoint(readConcertRecovery(bookId));
        return;
      }
      setStatus({ id: current.id, result: latest });
      if (latest.needsReview || !latest.nextAvailable) return;
      clearConcertRecovery(bookId, current.id);
      navigate(`${addressedBook}/playlists/${encodeURIComponent(current.playlistId)}/concert?${new URLSearchParams({ start: nextSong.id, recovery: "1" })}`);
    } catch {
      notify("공연 진행 위치를 다시 확인하지 못했어요.", "error");
    } finally {
      setOpening(false);
    }
  }

  return (
    <section className="mb-5 rounded-2xl border border-[#9876af]/40 bg-[#211a2f] p-4 sm:p-5" aria-labelledby="concert-recovery-title">
      <h2 id="concert-recovery-title" className="text-base font-semibold">이 브라우저에 남은 공연 기록</h2>
      <dl className="mt-2 flex flex-wrap gap-x-7 gap-y-2 text-sm">
        <div><dt className="text-xs text-[#c5b7d6]">신청곡</dt><dd className="mt-0.5 break-words">{requestSong?.title ?? "곡을 찾을 수 없어요"}</dd></div>
        <div><dt className="text-xs text-[#c5b7d6]">다음 예정곡</dt><dd className="mt-0.5 break-words">{nextSong?.title ?? "저장된 다음 곡 없음"}</dd></div>
      </dl>
      <p role="status" className="mt-2 text-sm text-[#e3d1f4]">
        {checking || !result ? "신청곡 상태를 확인하고 있어요."
          : !result.result ? "대기열이나 공연 순서를 확인하지 못했어요."
          : result.result.needsReview ? "이 신청곡은 재생 중으로 표시돼요. 신청곡 관리에서 상태를 정리해 주세요."
          : canOpen ? "다음 예정곡부터 공연을 열 수 있어요."
          : "다음 예정곡이 현재 공연 목록에 없어요."}
      </p>
      <div className="mt-3 flex flex-wrap items-center gap-2 text-sm">
        <Link to={`${addressedBook}/requests`} target="_blank" rel="noopener noreferrer" className="inline-flex min-h-10 items-center rounded-lg border border-white/15 px-3">
          신청곡 관리 열기
        </Link>
        <button type="button" onClick={refresh} disabled={checking || opening} className="min-h-10 rounded-lg px-2 text-[#d7c4e7] underline underline-offset-4 disabled:opacity-50">상태 다시 확인</button>
        {canOpen && (
          <button type="button" disabled={opening || checking} onClick={() => void continueConcert()}
            className="min-h-10 rounded-lg bg-[#e2c7ff] px-3 font-semibold text-[#251536] disabled:opacity-50">
            다음 예정곡부터 공연 열기
          </button>
        )}
        <button type="button" className="min-h-10 px-2 text-xs text-[#c5b7d6] underline underline-offset-4 sm:ml-auto"
          disabled={opening} onClick={() => { clearConcertRecovery(bookId, current.id); setCheckpoint(readConcertRecovery(bookId)); }}>
          기록 지우기
        </button>
      </div>
    </section>
  );
}
