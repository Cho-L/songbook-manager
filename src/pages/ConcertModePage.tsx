import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useNavigate, useParams, useSearchParams } from "react-router-dom";
import { ChevronLeft, ChevronRight, Music2, RotateCcw, Maximize, Lock, LockOpen } from "lucide-react";
import { parseLyrics, hasTimestamps, findCurrentLyricIndex } from "../utils/lyrics";
import { transposeChordsText } from "../utils/transpose";
import { useYouTubePlayer } from "../hooks/useYouTubePlayer";
import { useAuth } from "../hooks/useAuth";
import { usePlaylistSongIds } from "../hooks/usePlaylists";
import { useWakeLock } from "../hooks/useWakeLock";
import { usePreferences } from "../hooks/usePreferences";
import { useBookDesign } from "../hooks/useBookDesign";
import { getChromeCssVars } from "../utils/color";
import { RehearsalFollowUpEditor } from "../components/song/RehearsalFollowUpEditor";
import { ConcertRequestPanel } from "../components/song/ConcertRequestPanel";
import { LinkifiedText } from "../components/song/LinkifiedText";
import { useConcertRequestHandoff } from "../hooks/useConcertRequestHandoff";
import { useLivePublisher } from "../hooks/useLivePublisher";
import { useAccountLiveKey } from "../hooks/useAccountLiveKey";
import { useLyricOffset } from "../hooks/useLyricOffset";
import { useAutoLyrics } from "../hooks/useAutoLyrics";
import { AutoLyricsBar } from "../components/song/AutoLyricsBar";
import { buildLiveLyrics, buildLiveQueue, toLiveSong, type LiveStateInput } from "../utils/liveBroadcast";
import { canManageBook } from "../utils/permissions";
import { clearConcertRecovery, readConcertRecovery } from "../utils/concertRecovery";
import type { PublicQueueItem } from "../utils/songRequest";
import type { Song } from "../types/song";

interface ConcertModePageProps {
  songs: Song[];
  loading?: boolean;
}

// index 0~3 = sm/md/lg/xl. SongModePage와 동일한 순서를 쓰되, 공연 화면은
// 가사 가독성이 최우선이라 한 단계 더 큰 스케일을 쓴다 (기존 preferences 값은 그대로 baseline).
const FONT_SIZE_ORDER = ["sm", "md", "lg", "xl"] as const;
const CONCERT_LYRICS_SCALE = ["text-2xl", "text-3xl", "text-4xl", "text-5xl"];
const CONCERT_CHORDS_SCALE = ["text-base", "text-lg", "text-xl", "text-2xl"];
const LYRICS_FONT_FAMILY_CLASS: Record<string, string> = {
  system: "",
  serif: "font-serif",
  mono: "font-mono",
};

function clampIndex(i: number): number {
  return Math.max(0, Math.min(FONT_SIZE_ORDER.length - 1, i));
}

const CHROME_MUTED = "var(--book-chrome-muted, rgba(255,255,255,0.5))";
const CHROME_TEXT = "var(--book-chrome-text, rgba(255,255,255,0.85))";
const CHROME_BORDER = "var(--book-chrome-border, rgba(255,255,255,0.1))";
const CHROME_SURFACE = "var(--book-chrome-surface, rgba(255,255,255,0.05))";
const ACCENT = "var(--book-accent, #fbbf24)";

/**
 * 개인 콘서트 모드 — 플레이리스트를 실제 공연 세트리스트처럼 사용하는 전용 화면.
 * 일반 SongMode(SongModePage.tsx)는 그대로 두고, 이 페이지는 별도로 추가된 것이다.
 * 가사/코드/YouTube 재생/Wake Lock은 전부 기존 훅과 유틸을 그대로 재사용하고,
 * 색상은 user_preferences가 아니라 현재 노래책의 Book Design(getChromeCssVars 포함)을 쓴다.
 * user_preferences는 글자 크기/폰트의 baseline을 읽어오는 용도로만 쓰고 저장(update)은 절대 하지 않는다.
 */
export function ConcertModePage(props: ConcertModePageProps) {
  const { ownerId, playlistId } = useParams();
  const [params] = useSearchParams();
  return <ConcertSession key={`${ownerId}:${playlistId}:${params.get("rehearsal") === "1"}:${params.get("recovery") ?? ""}`} {...props} />;
}

function ConcertSession({ songs, loading }: ConcertModePageProps) {
  const { ownerId, playlistId } = useParams();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const rehearsal = searchParams.get("rehearsal") === "1";
  const { profile: currentUser } = useAuth();
  const showRequestPanel = !rehearsal && Boolean(ownerId) && canManageBook(currentUser, ownerId);
  const { songIds: playlistSongIds, loading: playlistLoading } = usePlaylistSongIds(playlistId);
  const { design } = useBookDesign(ownerId);
  const { preferences } = usePreferences(currentUser?.id);
  const wakeLock = useWakeLock();

  const startSongId = searchParams.get("start") ?? undefined;
  const recoveryId = searchParams.get("recovery");
  const [cursor, setIndex] = useState<number | null>(null);
  const [restartKey, setRestartKey] = useState(0);
  const [waitingForRequest, setWaitingForRequest] = useState(false);
  const startIndex = startSongId ? playlistSongIds.indexOf(startSongId) : -1;
  const initialIndex = Math.max(0, startIndex);
  const index = cursor ?? initialIndex;
  const missingRecoverySong = Boolean(recoveryId && cursor === null &&
    (startIndex < 0 || !songs.some((item) => item.id === startSongId && item.ownerId === ownerId)));

  const total = playlistSongIds.length;
  const finished = total > 0 && index >= total;
  const currentSongId = !finished && !missingRecoverySong ? playlistSongIds[index] : undefined;
  const nextSongId = !finished && index + 1 < total ? playlistSongIds[index + 1] : undefined;
  const { insertion, pending, schedule, cancelSchedule, start, finish } = useConcertRequestHandoff(ownerId, playlistId, nextSongId, showRequestPanel);
  const scheduled = showRequestPanel && insertion?.phase === "scheduled" ? insertion : null;
  const requested = showRequestPanel && insertion?.phase === "playing" ? insertion : null;
  const interrupted = insertion?.phase === "interrupted";
  const rawSong = interrupted ? undefined : requested?.song ?? songs.find((s) => s.id === currentSongId);
  const auto = useAutoLyrics(rawSong);
  const song = auto.song;
  const nextSong = nextSongId ? songs.find((s) => s.id === nextSongId) : undefined;
  useEffect(() => {
    if (!recoveryId || !ownerId || !showRequestPanel || loading || playlistLoading || missingRecoverySong
      || !rawSong || rawSong.id !== startSongId || rawSong.ownerId !== ownerId) return;
    const checkpoint = readConcertRecovery(ownerId, recoveryId);
    if (checkpoint?.playlistId === playlistId && checkpoint?.nextSongId === startSongId) {
      clearConcertRecovery(ownerId, recoveryId);
    }
  }, [loading, missingRecoverySong, ownerId, playlistId, playlistLoading, rawSong, recoveryId, showRequestPanel, startSongId]);

  const bookStyle = {
    "--book-accent": design.accentColor,
    "--book-background": design.backgroundColor,
    "--book-surface": design.surfaceColor,
    "--book-text": design.textColor,
    ...getChromeCssVars(design.backgroundColor),
    backgroundColor: design.backgroundColor,
    color: design.textColor,
  } as React.CSSProperties;

  const advancePlaylist = useCallback(() => {
    setWaitingForRequest(false);
    setIndex((i) => Math.min(total, (i ?? initialIndex) + 1));
  }, [initialIndex, total]);
  const goPrev = useCallback(() => {
    if (pending || requested || interrupted || missingRecoverySong || index === 0) return;
    cancelSchedule();
    setWaitingForRequest(false);
    setIndex((i) => Math.max(0, (i ?? initialIndex) - 1));
  }, [cancelSchedule, index, initialIndex, interrupted, missingRecoverySong, pending, requested]);
  const returnFromRequest = useCallback(async (status: "done" | "approved") => {
    if (await finish(status)) advancePlaylist();
  }, [advancePlaylist, finish]);
  const goNext = useCallback(() => {
    if (pending || interrupted || missingRecoverySong) return;
    if (requested) void returnFromRequest("done");
    else if (scheduled) void start();
    else advancePlaylist();
  }, [advancePlaylist, interrupted, missingRecoverySong, pending, requested, returnFromRequest, scheduled, start]);
  const onPlayerEnded = useCallback(() => {
    if (interrupted) return;
    if (scheduled) setWaitingForRequest(true);
    else if (!pending) {
      if (requested) void returnFromRequest("done");
      else advancePlaylist();
    }
  }, [advancePlaylist, interrupted, pending, requested, returnFromRequest, scheduled]);
  const restart = useCallback(() => {
    if (pending || interrupted) return;
    setWaitingForRequest(false);
    setRestartKey((k) => k + 1);
  }, [interrupted, pending]);

  const exitConcert = useCallback(async () => {
    if (pending || (requested && !await finish("approved"))) return;
    if (document.fullscreenElement) {
      document.exitFullscreen().catch(() => {});
    }
    if (rehearsal) {
      navigate({ pathname: `/books/${ownerId}/broadcast-prep`, search: new URLSearchParams({ playlist: playlistId ?? "" }).toString() });
    } else {
      navigate(playlistId ? `/books/${ownerId}/playlists/${playlistId}` : `/books/${ownerId}`);
    }
  }, [finish, navigate, ownerId, pending, playlistId, rehearsal, requested]);

  useEffect(() => {
    if (!requested && !pending) return;
    function checkLeaving(event: BeforeUnloadEvent) {
      event.preventDefault();
      event.returnValue = "";
    }
    window.addEventListener("beforeunload", checkLeaving);
    return () => window.removeEventListener("beforeunload", checkLeaving);
  }, [requested, pending]);

  // 키보드: ← 이전 / → 다음 / Esc 종료. 기존 YouTube 훅이 play/pause를 노출하지 않아서
  // (새로운 플레이어 제어를 만들지 않기 위해) Space 재생/일시정지는 구현하지 않는다.
  useEffect(() => {
    function handleKeyDown(e: KeyboardEvent) {
      if (e.repeat) return;
      const t = e.target as HTMLElement | null;
      const typing = !!t && (t.tagName === "INPUT" || t.tagName === "TEXTAREA" || t.tagName === "SELECT" || t.isContentEditable);
      if (typing || e.isComposing) return;
      const plain = !e.ctrlKey && !e.metaKey && !e.altKey;
      if (e.key === "ArrowLeft") goPrev();
      else if (e.key === "ArrowRight") goNext();
      else if (plain && (e.key === "p" || e.key === "P")) goPrev();
      else if (plain && (e.key === "n" || e.key === "N")) goNext();
      else if (e.key === "Escape") exitConcert();
    }
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [goPrev, goNext, exitConcert]);

  const lyricLines = useMemo(() => parseLyrics(song?.lyrics), [song?.lyrics]);
  const isSynced = hasTimestamps(lyricLines) && Boolean(song?.youtubeVideoId);

  const playerContainerId = song
    ? `concertmode-yt-player-${song.id}-${restartKey}${requested ? `-${requested.request.id}` : ""}`
    : "concertmode-yt-player";
  // 기존 SongMode와 동일한 IFrame Player 훅 재사용. onEnded로 다음 곡 자동 진행(연속 공연).
  const { currentTime, duration, playbackError, phase, seekCount, getNow, getRate } = useYouTubePlayer(
    playerContainerId,
    song?.youtubeVideoId,
    Boolean(song?.youtubeVideoId),
    onPlayerEnded
  );
  // SongMode 에서 맞춰 둔 곡별 가사 싱크 보정값을 그대로 쓴다 (공연 화면에는 조절 버튼이 없다)
  const lyricOffset = useLyricOffset(song?.id);
  const offsetSec = auto.applied ? 0 : lyricOffset.offset;
  const currentLineIndex = isSynced ? findCurrentLyricIndex(lyricLines, currentTime - offsetSec) : -1;

  useAccountLiveKey(ownerId, !rehearsal && Boolean(currentUser && currentUser.id === ownerId));

  // 방송 오버레이로 현재 공연 상태 내보내기. 공연이 끝나면 mode="finished"로 알려 종료 화면을 띄울 수 있게 한다.
  const liveState = useMemo<LiveStateInput | null>(() => {
    if (!ownerId || total === 0) return null;
    const queue = buildLiveQueue(playlistSongIds, songs);
    const inserted = requested ?? scheduled;
    if (inserted) queue.splice(index + 1, 0, {
      id: inserted.request.id, title: inserted.song.title, artist: inserted.song.artist, requester: inserted.request.requesterName,
    });
    if (finished) {
      return { bookId: ownerId, mode: "finished", lines: [], lineIndex: -1, synced: false, index: total, total, queue };
    }
    if (!song) return null;
    const { lines, lineIndex, pron, trans, times } = buildLiveLyrics(isSynced ? lyricLines : [], currentLineIndex, offsetSec);
    return {
      bookId: ownerId,
      mode: "concert",
      song: toLiveSong(song, requested?.request.requesterName),
      lines,
      ...(pron ? { pron } : {}),
      ...(trans ? { trans } : {}),
      lineIndex,
      synced: isSynced,
      ...(phase !== "idle" ? { playback: phase === "playing" ? ("playing" as const) : phase === "buffering" ? ("waiting" as const) : ("paused" as const) } : {}),
      ...(isSynced ? { times, off: offsetSec, seek: seekCount } : {}),
      index: requested ? index + 1 : index,
      total: inserted ? total + 1 : total,
      queue,
    };
  }, [ownerId, total, finished, song, playlistSongIds, songs, lyricLines, isSynced, currentLineIndex, index, offsetSec, phase, seekCount, requested, scheduled]);
  const liveClock = useCallback((): { pos: number; rate: number } | null => {
    const t = getNow();
    return t === undefined ? null : { pos: t, rate: getRate() };
  }, [getNow, getRate]);
  useLivePublisher(liveState, liveClock, !rehearsal && !interrupted, !interrupted);

  const lineRefs = useRef<Array<HTMLParagraphElement | null>>([]);
  useEffect(() => {
    if (!isSynced || currentLineIndex < 0) return;
    lineRefs.current[currentLineIndex]?.scrollIntoView({ behavior: "smooth", block: "center" });
  }, [isSynced, currentLineIndex]);

  // 임베드 재생 불가 영상: 기존 SongMode와 동일하게 감지해서 새 탭으로 연다.
  // 다만 공연은 계속 이어가야 하므로 상세 페이지로 나가지 않고 다음 곡으로 자동 진행한다.
  useEffect(() => {
    if (!rehearsal && !requested && playbackError && song?.youtubeVideoId) {
      window.open(
        `https://www.youtube.com/watch?v=${song.youtubeVideoId}`,
        "_blank",
        "noopener,noreferrer"
      );
      onPlayerEnded();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [playbackError, song?.youtubeVideoId, rehearsal, requested]);

  async function toggleFullscreen() {
    try {
      if (document.fullscreenElement) {
        await document.exitFullscreen();
      } else {
        await document.documentElement.requestFullscreen();
      }
    } catch {
      // 브라우저가 거부하거나 지원하지 않는 경우 — 조용히 무시 (치명적 오류로 취급 안 함)
    }
  }

  const lyricsIndex = clampIndex(FONT_SIZE_ORDER.indexOf(preferences.lyricsFontSize));
  const chordsIndex = clampIndex(FONT_SIZE_ORDER.indexOf(preferences.chordsFontSize));
  const displayedChords = transposeChordsText(song?.chords, 0);
  const nextTitle = scheduled?.song.title ?? nextSong?.title;
  const nextLabel = scheduled ? "예약 신청곡 시작" : requested ? "신청곡 완료하고 공연 복귀" : index + 1 >= total ? "공연 마치기" : "다음 곡";
  const findRequestSong = (item: PublicQueueItem) =>
    songs.find((candidate) => candidate.id === item.songId && candidate.ownerId === ownerId);

  if (loading || playlistLoading) {
    return (
      <div className="min-h-screen flex items-center justify-center text-sm" style={bookStyle}>
        <span style={{ color: CHROME_MUTED }}>불러오는 중...</span>
      </div>
    );
  }

  if (interrupted) {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center gap-3 px-6 text-center" style={bookStyle}>
        <p role="status">{insertion.reason === "unknown-start"
          ? "신청곡 시작 여부를 확인하지 못했어요. 방송 준비에서 신청곡 상태를 확인해 주세요."
          : "다른 화면에서 신청곡 상태가 바뀌어 이 공연 화면을 멈췄어요."}</p>
        <button type="button" onClick={() => navigate(`/books/${ownerId}/broadcast-prep`)} className="min-h-10 underline" style={{ color: CHROME_TEXT }}>
          방송 준비로 돌아가기
        </button>
      </div>
    );
  }

  if (total === 0 && !missingRecoverySong) {
    return (
      <div
        className="min-h-screen flex flex-col items-center justify-center text-center px-6"
        style={bookStyle}
      >
        <p className="text-sm mb-3" style={{ color: CHROME_MUTED }}>
          이 플레이리스트에는 곡이 없어요.
        </p>
        <button onClick={exitConcert} className="text-sm px-3 py-2" style={{ color: ACCENT }}>
          돌아가기
        </button>
      </div>
    );
  }

  if (finished) {
    return (
      <div
        className="min-h-screen flex flex-col items-center justify-center text-center px-6"
        style={bookStyle}
      >
        <p className="text-2xl font-semibold font-serif mb-2">🎉 공연이 끝났습니다</p>
        <p className="text-sm mb-8" style={{ color: CHROME_MUTED }}>
          {total}곡을 모두 불렀어요.
        </p>
        <div className="flex flex-col gap-2.5 w-full max-w-xs">
          <button
            onClick={() => setIndex(0)}
            className="rounded-xl font-medium py-3"
            style={{ backgroundColor: ACCENT, color: "#14161F" }}
          >
            처음부터 다시
          </button>
          <button
            onClick={exitConcert}
            className="rounded-xl py-3 border"
            style={{ borderColor: CHROME_BORDER, color: CHROME_TEXT }}
          >
            {rehearsal ? "방송 준비로 돌아가기" : "노래책으로 돌아가기"}
          </button>
        </div>
      </div>
    );
  }

  if (!song) {
    return (
      <div className="min-h-screen flex items-center justify-center text-sm" style={bookStyle}>
        {missingRecoverySong ? (
          <div className="text-center" style={{ color: CHROME_TEXT }}>
            <p>저장한 다음 곡을 찾을 수 없어요.</p>
            <button type="button" onClick={() => navigate(`/books/${ownerId}/broadcast-prep`)} className="mt-3 min-h-10 underline">방송 준비로 돌아가기</button>
          </div>
        ) : <span style={{ color: CHROME_MUTED }}>곡을 찾을 수 없어요.</span>}
      </div>
    );
  }

  return (
    <div className="book-focus min-h-screen flex flex-col" style={bookStyle}>
      {/* 상단 바 */}
      {rehearsal && <p className="px-5 pt-4 text-center text-sm font-medium" style={{ color: CHROME_TEXT }}>리허설 · OBS 송출 꺼짐</p>}
      <div className="flex items-center justify-between px-5 lg:px-8 pt-5 pb-2 shrink-0">
        <button
          onClick={exitConcert}
          className="flex items-center gap-1 text-[13px] py-1.5 pr-2"
          style={{ color: CHROME_MUTED }}
        >
          <ChevronLeft className="h-4 w-4" /> 종료
        </button>
        <div className="flex items-center gap-3">
          {wakeLock.isSupported && (
            <button
              type="button"
              onClick={wakeLock.toggle}
              aria-pressed={wakeLock.enabled}
              title={wakeLock.enabled ? "화면 유지 중" : "화면 유지"}
              className="p-1.5"
              style={{ color: wakeLock.enabled ? ACCENT : CHROME_MUTED }}
            >
              {wakeLock.enabled ? <LockOpen className="h-4 w-4" /> : <Lock className="h-4 w-4" />}
            </button>
          )}
          <button
            type="button"
            onClick={toggleFullscreen}
            title="전체화면 전환"
            className="p-1.5 hidden sm:block"
            style={{ color: CHROME_MUTED }}
          >
            <Maximize className="h-4 w-4" />
          </button>
          <span className="text-[13px]" style={{ color: CHROME_MUTED }}>
            {index + 1} / {total}
          </span>
        </div>
      </div>

      {/* 본문: PC에서는 좌(가사/영상) + 우(공연 큐) 2단 레이아웃, 모바일은 1단 */}
      <div className="flex-1 w-full max-w-7xl mx-auto px-5 lg:px-10 pb-40 lg:grid lg:grid-cols-[1fr_320px] lg:gap-12">
        <div className="min-w-0">
          <h1 className="text-2xl lg:text-3xl font-semibold font-serif break-words">
            {song.title}
          </h1>
          <p className="text-sm mt-0.5 mb-1 break-words" style={{ color: CHROME_MUTED }}>
            {song.artist}
          </p>
          {rehearsal && ownerId && song.ownerId === ownerId && canManageBook(currentUser, ownerId) && (
            <div className="mt-3">
              <RehearsalFollowUpEditor key={`${ownerId}:${song.id}`} ownerId={ownerId} songId={song.id} backgroundColor={design.backgroundColor} />
            </div>
          )}

          {requested && <p role="status" className="my-2 text-sm font-semibold" style={{ color: CHROME_TEXT }}>신청곡 · {requested.request.requesterName}</p>}
          {nextTitle && (
            <p className="text-[12.5px] mb-4 break-words" style={{ color: CHROME_MUTED }}>
              {scheduled ? "다음 신청곡" : requested ? "공연 복귀" : "다음 곡"} · {nextTitle}
            </p>
          )}
          {scheduled && (
            <p className="mb-4 text-sm break-words" style={{ color: CHROME_TEXT }}>
              복귀할 곡 · {nextSong?.title ?? "이후 예정곡 없음"}
            </p>
          )}
          {requested && (
            <button type="button" disabled={pending} onClick={() => void returnFromRequest("approved")}
              className="mb-4 min-h-10 rounded-md px-3 py-2 text-sm underline underline-offset-4 disabled:opacity-50" style={{ color: CHROME_TEXT }}>
              신청곡을 대기열로 돌리고 공연 복귀
            </button>
          )}

          {song.youtubeVideoId ? (
            playbackError ? (
              <div
                className="aspect-video w-full max-w-3xl rounded-lg mb-6 border flex flex-col items-center justify-center gap-2 text-center px-6"
                style={{ borderColor: CHROME_BORDER, backgroundColor: CHROME_SURFACE }}
              >
                <p className="text-[13px]" style={{ color: CHROME_MUTED }}>
                  {rehearsal || requested ? "이 MR은 여기서 재생할 수 없어요." : scheduled ? "MR을 새 탭에서 열었어요. 준비되면 예약 신청곡을 시작하세요." : "이 영상은 여기서 재생할 수 없어 새 탭으로 열었어요. 다음 곡으로 넘어갑니다..."}
                </p>
                {rehearsal && (
                  <a href={`https://www.youtube.com/watch?v=${song.youtubeVideoId}`} target="_blank" rel="noopener noreferrer"
                    className="min-h-10 rounded-md px-3 py-2 text-sm underline underline-offset-4" style={{ color: CHROME_TEXT }}>
                    YouTube에서 확인하기
                  </a>
                )}
              </div>
            ) : (
              <div className="aspect-video w-full max-w-3xl rounded-lg overflow-hidden mb-6">
                <div id={playerContainerId} className="w-full h-full" />
              </div>
            )
          ) : null}

          {song.chords && (
            <pre
              className={`whitespace-pre-wrap break-words font-mono mb-5 leading-relaxed ${CONCERT_CHORDS_SCALE[chordsIndex]}`}
              style={{ color: ACCENT }}
            >
              {displayedChords}
            </pre>
          )}

          <AutoLyricsBar auto={auto} currentTime={currentTime} mrDuration={duration} />

          {lyricLines.length > 0 ? (
            <div
              className={`max-w-3xl leading-[2.1] ${CONCERT_LYRICS_SCALE[lyricsIndex]} ${
                LYRICS_FONT_FAMILY_CLASS[preferences.fontFamily] ?? ""
              }`}
            >
              {lyricLines.map((line, i) => {
                if (line.text === "") return <div key={i} className="h-5" aria-hidden="true" />;
                const isCurrent = isSynced && i === currentLineIndex;
                const isPast = isSynced && currentLineIndex >= 0 && i < currentLineIndex;
                return (
                  <p
                    key={i}
                    ref={(el) => {
                      lineRefs.current[i] = el;
                    }}
                    className="break-words transition-all duration-300 font-semibold"
                    style={{
                      color: isCurrent ? ACCENT : "var(--book-text, #ffffff)",
                      opacity: isCurrent ? 1 : isPast ? 0.4 : isSynced ? 0.7 : 0.92,
                    }}
                  >
                    <LinkifiedText text={line.text} />
                  </p>
                );
              })}
            </div>
          ) : (
            <div className="flex flex-col items-center text-center py-10">
              <Music2 className="h-7 w-7 mb-2" strokeWidth={1.5} style={{ color: CHROME_MUTED }} />
              <p className="text-sm" style={{ color: CHROME_MUTED }}>
                등록된 가사가 없어요
              </p>
              <p className="text-[12.5px] mt-1" style={{ color: CHROME_MUTED, opacity: 0.8 }}>
                곡 정보에 가사를 추가하면 이곳에 표시돼요
              </p>
            </div>
          )}
        </div>

        {/* PC 전용 공연 진행 사이드바 */}
        <aside className="hidden min-w-0 lg:block" aria-label="공연 진행">
          <div className="sticky top-8 max-h-[calc(100dvh-8rem)] space-y-4 overflow-y-auto pr-1">
            {showRequestPanel && ownerId && (
              <>
                <dl className="grid grid-cols-2 gap-x-3 gap-y-1 rounded-2xl border p-3.5 text-sm"
                  style={{ backgroundColor: CHROME_SURFACE, borderColor: CHROME_BORDER, color: CHROME_TEXT }}>
                  <div className="min-w-0">
                    <dt className="text-xs" style={{ color: CHROME_MUTED }}>현재 곡</dt>
                    <dd className="mt-1 break-words font-semibold">{song.title}</dd>
                  </div>
                  <div className="min-w-0">
                    <dt className="text-xs" style={{ color: CHROME_MUTED }}>{scheduled || requested ? "복귀할 곡" : "다음 예정곡"}</dt>
                    <dd className="mt-1 break-words">{nextSong?.title ?? "이후 예정곡 없음"}</dd>
                  </div>
                </dl>
                {scheduled && (
                  <div className="flex items-center justify-between gap-3 text-sm" style={{ color: CHROME_TEXT }}>
                    <p className="min-w-0 break-words">다음에 부를 신청곡 · {scheduled.song.title}</p>
                    <button type="button" disabled={pending} onClick={() => { cancelSchedule(); setWaitingForRequest(false); }} className="min-h-9 shrink-0 px-2 text-xs underline">예약 취소</button>
                  </div>
                )}
                <ConcertRequestPanel key={ownerId} bookId={ownerId} scheduledId={scheduled?.request.id}
                  locked={pending || Boolean(requested)} canSchedule={(item) => Boolean(findRequestSong(item))}
                  onSchedule={(item) => { const matched = findRequestSong(item); if (matched) schedule(item, matched); }} />
              </>
            )}
            <div>
              <h2 className="mb-2 text-xs font-medium" style={{ color: CHROME_MUTED }}>공연 순서</h2>
              <div className="flex flex-col gap-1">
                {playlistSongIds.map((sid, i) => {
                  const s = songs.find((x) => x.id === sid);
                  if (!s) return null;
                  const isCurrent = i === index && !requested;
                  return (
                    <button
                      key={sid}
                      type="button"
                      aria-current={isCurrent ? "true" : undefined}
                      disabled={pending || Boolean(requested)}
                      onClick={() => {
                        if (i === index) return;
                        cancelSchedule();
                        setWaitingForRequest(false);
                        setIndex(i);
                      }}
                      className="text-left rounded-lg px-3 py-2 text-[13px] truncate"
                      style={{
                        backgroundColor: isCurrent ? CHROME_SURFACE : "transparent",
                        color: isCurrent ? "var(--book-text, #ffffff)" : CHROME_MUTED,
                        opacity: i < index && !isCurrent ? 0.5 : 1,
                        fontWeight: isCurrent ? 600 : 400,
                      }}
                    >
                      {i + 1}. {s.title}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        </aside>
      </div>

      {/* 하단 컨트롤 바 — 모바일/PC 공통, 큰 터치 영역 */}
      <div
        className="fixed bottom-0 left-0 right-0 border-t px-5 py-3"
        style={{ backgroundColor: design.backgroundColor, borderColor: CHROME_BORDER }}
      >
        {scheduled && waitingForRequest && (
          <p role="status" className="mb-2 text-center text-sm font-semibold" style={{ color: CHROME_TEXT }}>
            예정곡이 끝났어요. 준비되면 예약 신청곡을 시작하세요.
          </p>
        )}
        <div className="flex items-center justify-center gap-3">
          <button
            type="button"
            onClick={goPrev}
            disabled={index === 0 || pending || Boolean(requested)}
            className="flex-1 max-w-[160px] rounded-xl py-3.5 border disabled:opacity-30 flex items-center justify-center gap-1.5"
            style={{ borderColor: CHROME_BORDER, color: CHROME_TEXT }}
            aria-label="이전 곡"
          >
            <ChevronLeft className="h-4 w-4" /> 이전
          </button>
          <button
            type="button"
            onClick={restart}
            disabled={pending}
            className="rounded-full p-3.5"
            style={{ backgroundColor: CHROME_SURFACE, color: CHROME_TEXT }}
            aria-label="현재 곡 다시 시작"
            title="현재 곡 다시 시작"
          >
            <RotateCcw className="h-4 w-4" />
          </button>
          <button
            type="button"
            onClick={goNext}
            disabled={pending}
            className={`flex-1 rounded-xl py-3.5 flex items-center justify-center gap-1.5 font-medium disabled:opacity-50 ${insertion ? "max-w-[220px]" : "max-w-[160px]"}`}
            style={{ backgroundColor: ACCENT, color: "#14161F" }}
            aria-label={nextLabel}
          >
            {/* 마지막 곡에서 누르면 "공연 종료" 화면으로 넘어가므로, 실수로 누르지 않게 라벨로 알려준다 */}
            {pending ? "처리 중…" : scheduled || requested ? nextLabel : index + 1 >= total ? "마치기" : "다음"} <ChevronRight className="h-4 w-4" />
          </button>
        </div>
      </div>
    </div>
  );
}
