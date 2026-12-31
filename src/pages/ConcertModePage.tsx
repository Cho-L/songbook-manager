import { useSongReading } from "../hooks/useSongReading";
import { ChzzkRequests } from "../components/ChzzkRequests";
import { BroadcastChapters } from "../components/BroadcastChapters";
import { markTrack } from "../services/markTrack";
import { RecordPerformance } from "../components/song/RecordPerformance";
import { usePerformanceRecorder } from "../hooks/useDirectPlays";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useLocation, useNavigate, useParams, useSearchParams } from "react-router-dom";
import { ChevronLeft, ChevronRight, RotateCcw, Maximize, Lock, LockOpen, ScanText, ListMusic, SkipForward, Minus, Plus } from "lucide-react";
import { parseLyrics, hasTimestamps, findCurrentLyricIndex } from "../utils/lyrics";
import { transposeChordsText } from "../utils/transpose";
import { useYouTubePlayer } from "../hooks/useYouTubePlayer";
import { useAuth } from "../hooks/useAuth";
import { usePlaylistSongIds } from "../hooks/usePlaylists";
import { useWakeLock } from "../hooks/useWakeLock";
import { usePreferences } from "../hooks/usePreferences";
import { useBookDesign } from "../hooks/useBookDesign";
import { getBookAppearance } from "../utils/bookAppearance";
import { getChromeCssVars, hasLowTextContrast } from "../utils/color";
import { RehearsalFollowUpEditor } from "../components/song/RehearsalFollowUpEditor";
import { ConcertRequestPanel } from "../components/song/ConcertRequestPanel";
import { useLyricPlayback } from "../hooks/useExternalClock";
import { ExternalLyrics, StageLyrics, Transport } from "../components/song/Performance";
import { useConcertRequestHandoff } from "../hooks/useConcertRequestHandoff";
import { useLivePublisher } from "../hooks/useLivePublisher";
import { useAccountLiveKey } from "../hooks/useAccountLiveKey";
import { formatOffsetSec, OFFSET_STEP_SEC } from "../lyrics/lyricOffset";
import { useLyricOffset } from "../hooks/useLyricOffset";
import { useLyricTranslation } from "../hooks/useLyricTranslation";
import { useAutoLyrics } from "../hooks/useAutoLyrics";
import { AutoLyricsBar } from "../components/song/AutoLyricsBar";
import { buildLiveLyrics, buildLiveQueue, toLiveSong, type LiveStateInput } from "../utils/liveBroadcast";
import { canManageBook } from "../utils/permissions";
import { clearConcertRecovery, readConcertRecovery } from "../utils/concertRecovery";
import type { BroadcastQueueItem } from "../utils/songRequest";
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

// Keep the scrollable lyrics above the fixed controls, including when extra tools wrap.
function fitConcertReader(stage: HTMLDivElement | null) {
  if (!stage) return;
  const footer = stage.querySelector<HTMLElement>(".stage-footer");
  if (!footer) return;
  let frame = 0;
  function resize() {
    cancelAnimationFrame(frame);
    frame = requestAnimationFrame(() => {
      const reader = stage?.querySelector<HTMLElement>(".stage-reader");
      if (!reader || !footer) return;
      const available = footer.getBoundingClientRect().top - reader.getBoundingClientRect().top - 16;
      stage?.style.setProperty("--concert-space", Math.floor(available) + "px");
    });
  }
  const observer = new ResizeObserver(resize);
  stage.querySelectorAll(".stage-main, .stage-heading, .stage-nav, .stage-footer, .stage-rail")
    .forEach(element => observer.observe(element));
  window.addEventListener("resize", resize);
  return () => {
    observer.disconnect();
    cancelAnimationFrame(frame);
    window.removeEventListener("resize", resize);
  };
}

function ConcertSession({ songs, loading }: ConcertModePageProps) {
  const { ownerId, playlistId } = useParams();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const rehearsal = searchParams.get("rehearsal") === "1";
  const reviewOnly = useLocation().state?.reviewOnly === true;
  const fromPlaylist = searchParams.get("from") === "playlist";
  const { profile: currentUser } = useAuth();
  const showRequestPanel = !rehearsal && Boolean(ownerId) && currentUser?.id === ownerId;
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
  const missingStartSong = Boolean((recoveryId || (rehearsal && startSongId)) && cursor === null &&
    (startIndex < 0 || !songs.some((item) => item.id === startSongId && item.ownerId === ownerId)));

  const total = playlistSongIds.length;
  const finished = total > 0 && index >= total;
  const currentSongId = !finished && !missingStartSong ? playlistSongIds[index] : undefined;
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
    if (!recoveryId || !ownerId || !showRequestPanel || loading || playlistLoading || missingStartSong
      || !rawSong || rawSong.id !== startSongId || rawSong.ownerId !== ownerId) return;
    const checkpoint = readConcertRecovery(ownerId, recoveryId);
    if (checkpoint?.playlistId === playlistId && checkpoint?.nextSongId === startSongId) {
      clearConcertRecovery(ownerId, recoveryId);
    }
  }, [loading, missingStartSong, ownerId, playlistId, playlistLoading, rawSong, recoveryId, showRequestPanel, startSongId]);

  const [focusLyrics, setFocusLyrics] = useState(false);
  const [normalSize, setNormalSize] = useState<number | null>(null);
  const [focusSize, setFocusSize] = useState<number | null>(null);
  const queueRef = useRef<HTMLElement>(null);
  useEffect(() => {
    const queue = queueRef.current;
    const current = queue?.querySelector<HTMLElement>("button[aria-current]");
    if (!queue || !current || showRequestPanel) return;
    queue.scrollTop = current.offsetTop - queue.clientHeight / 3;
  }, [index, showRequestPanel, rawSong?.id, focusLyrics]);

  const bookStyle = {
    "--book-accent": design.accentColor,
    "--stage-accent-ink": hasLowTextContrast(design.accentColor, design.backgroundColor) ? CHROME_TEXT : design.accentColor,
    "--book-accent-foreground": hasLowTextContrast("#000", design.accentColor) ? "#fff" : "#111",
    "--book-background": design.backgroundColor,
    "--book-surface": design.surfaceColor,
    "--book-text": design.textColor,
    ...getChromeCssVars(design.backgroundColor),
    ...getBookAppearance(design),
    color: hasLowTextContrast(design.textColor, design.backgroundColor) ? CHROME_TEXT : design.textColor,
  } as React.CSSProperties;

  const advancePlaylist = useCallback(() => {
    setWaitingForRequest(false);
    setIndex((i) => Math.min(total, (i ?? initialIndex) + 1));
  }, [initialIndex, total]);
  const goPrev = useCallback(() => {
    if (pending || requested || interrupted || missingStartSong || index === 0) return;
    cancelSchedule();
    setWaitingForRequest(false);
    setIndex((i) => Math.max(0, (i ?? initialIndex) - 1));
  }, [cancelSchedule, index, initialIndex, interrupted, missingStartSong, pending, requested]);
  const returnFromRequest = useCallback(async (status: "done" | "approved") => {
    if (await finish(status)) advancePlaylist();
  }, [advancePlaylist, finish]);
  const goNext = useCallback(() => {
    if (pending || interrupted || missingStartSong) return;
    if (requested) void returnFromRequest("done");
    else if (scheduled) void start();
    else advancePlaylist();
  }, [advancePlaylist, interrupted, missingStartSong, pending, requested, returnFromRequest, scheduled, start]);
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
    if (rehearsal && fromPlaylist && playlistId) {
      navigate(`/books/${ownerId}/playlists/${playlistId}`, {
        replace: true, state: { reviewOnly, focusSongId: startSongId },
      });
    } else if (rehearsal) {
      navigate({ pathname: `/books/${ownerId}/broadcast-prep`, search: new URLSearchParams({ playlist: playlistId ?? "" }).toString() });
    } else {
      navigate(playlistId ? `/books/${ownerId}/playlists/${playlistId}` : `/books/${ownerId}`);
    }
  }, [finish, navigate, ownerId, pending, playlistId, rehearsal, requested, fromPlaylist, reviewOnly, startSongId]);

  useEffect(() => {
    if (!requested && !pending) return;
    function checkLeaving(event: BeforeUnloadEvent) {
      event.preventDefault();
      event.returnValue = "";
    }
    window.addEventListener("beforeunload", checkLeaving);
    return () => window.removeEventListener("beforeunload", checkLeaving);
  }, [requested, pending]);

  // 집중 화면에서는 Esc로 기본 화면을 먼저 복원한다.
  useEffect(() => {
    function handleKeyDown(e: KeyboardEvent) {
      if (e.repeat || e.defaultPrevented || document.querySelector('dialog[open], [role="dialog"][aria-modal="true"]')) return;
      const t = e.target as HTMLElement | null;
      const typing = !!t && (t.tagName === "INPUT" || t.tagName === "TEXTAREA" || t.tagName === "SELECT" || t.isContentEditable);
      if (typing || e.isComposing) return;
      const plain = !e.ctrlKey && !e.metaKey && !e.altKey;
      if (!plain) return;
      if (e.key === "Escape" && focusLyrics) {
        setFocusLyrics(false);
        return;
      }
      if (e.code === "KeyF" && !e.shiftKey && song && !finished) {
        setFocusLyrics(value => !value);
        return;
      }
      if (e.key === "ArrowLeft") goPrev();
      else if (e.key === "ArrowRight") goNext();
      else if (e.key === "p" || e.key === "P") goPrev();
      else if (e.key === "n" || e.key === "N") goNext();
      else if (e.key === "Escape") exitConcert();
    }
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [goPrev, goNext, exitConcert, focusLyrics, song, finished]);

  const savedLines = useMemo(() => parseLyrics(song?.lyrics), [song?.lyrics]);
  const { lines: lyricLines, previewLines, control: translation } = useLyricTranslation(song?.id, savedLines, currentUser && currentUser.id === ownerId ? ownerId : undefined);
  const timed = hasTimestamps(lyricLines);

  const playerContainerId = song
    ? `concertmode-yt-player-${song.id}-${restartKey}${requested ? `-${requested.request.id}` : ""}`
    : "concertmode-yt-player";
  // 기존 SongMode와 동일한 IFrame Player 훅 재사용. onEnded로 다음 곡 자동 진행(연속 공연).
  const directBook = ownerId && currentUser?.id === ownerId && song?.ownerId === ownerId &&
    !rehearsal && !requested && !interrupted ? ownerId : undefined;
  const chapterBook = ownerId && currentUser?.id === ownerId && song?.ownerId === ownerId && !rehearsal ? ownerId : undefined;
  const recorder = usePerformanceRecorder(directBook, song?.id, playerContainerId);
  const player = useYouTubePlayer(
    playerContainerId,
    song?.youtubeVideoId,
    Boolean(song?.youtubeVideoId),
    covered => {
      recorder.ended(covered);
      onPlayerEnded();
    },
    chapterBook && song ? time => markTrack(chapterBook,song,time) : undefined
  );
  const { duration, playbackError } = player;
  const { timer, currentTime, phase, seekCount, getNow, getRate } = useLyricPlayback(
    player, song && timed && !song.youtubeVideoId && !finished ? JSON.stringify([ownerId, playerContainerId, rehearsal]) : undefined
  );
  const isSynced = timed && (Boolean(song?.youtubeVideoId) || timer.active);
  // 노래 부르기와 같은 곡별 보정값을 쓰고 외부 반주와 자동 가사는 각자 타이머를 사용한다.
  const lyricOffset = useLyricOffset(song?.id);
  const offsetSec = timer.available || auto.applied ? 0 : lyricOffset.offset;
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
  const focusIndex = focusSize ?? clampIndex(lyricsIndex + 1);
  const reading = useSongReading(currentUser?.id, ownerId, song?.ownerId === ownerId ? song?.id : undefined,
    normalSize ?? lyricsIndex, focusIndex);
  const sizeIndex = focusLyrics ? reading.focus : reading.size;
  const stepSize = (delta: -1 | 1) => {
    if (reading.available) reading.resize(delta, focusLyrics);
    else if (focusLyrics) setFocusSize(n => clampIndex((n ?? focusIndex) + delta));
    else setNormalSize(n => clampIndex((n ?? lyricsIndex) + delta));
  };
  const chordsIndex = clampIndex(FONT_SIZE_ORDER.indexOf(preferences.chordsFontSize));
  const displayedChords = transposeChordsText(song?.chords, 0);
  const upcoming = scheduled?.song ?? nextSong;
  const nextTitle = upcoming?.title;
  const cueLabel = scheduled ? "다음 신청곡" : requested ? "공연 복귀" : "다음 곡";
  const nextLabel = scheduled ? "예약 신청곡 시작" : requested ? "신청곡 완료하고 공연 복귀" : index + 1 >= total ? (rehearsal ? "리허설 마치기" : "공연 마치기") : "다음 곡";
  const findRequestSong = (item: BroadcastQueueItem) =>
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

  if (total === 0 && !missingStartSong) {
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
        <p className="text-2xl font-semibold font-serif mb-2">{rehearsal ? "리허설을 마쳤어요" : "🎉 공연이 끝났습니다"}</p>
        {showRequestPanel && ownerId && <BroadcastChapters songs={songs} key={ownerId} book={ownerId} />}
        <p className="text-sm mb-8" style={{ color: CHROME_MUTED }}>
          {rehearsal || startIndex > 0 ? "플레이리스트의 마지막 곡까지 진행했어요." : `${total}곡을 모두 불렀어요.`}
        </p>
        <div className="flex flex-col gap-2.5 w-full max-w-xs">
          <button
            onClick={() => setIndex(0)}
            className="rounded-xl font-medium py-3"
            style={{ backgroundColor: ACCENT, color: "var(--book-accent-foreground)" }}
          >
            처음부터 다시
          </button>
          <button
            onClick={exitConcert}
            className="rounded-xl py-3 border"
            style={{ borderColor: CHROME_BORDER, color: CHROME_TEXT }}
          >
            {rehearsal && !fromPlaylist ? "방송 준비로 돌아가기" : "플레이리스트로 돌아가기"}
          </button>
        </div>
      </div>
    );
  }

  if (!song) {
    return (
      <div className="min-h-screen flex items-center justify-center text-sm" style={bookStyle}>
        {missingStartSong ? (
          <div className="text-center" style={{ color: CHROME_TEXT }}>
            <p>{rehearsal ? "리허설을 시작할 곡을 찾을 수 없어요." : "저장한 다음 곡을 찾을 수 없어요."}</p>
            <button type="button" onClick={rehearsal ? exitConcert : () => navigate(`/books/${ownerId}/broadcast-prep`)} className="mt-3 min-h-10 underline">{rehearsal && fromPlaylist ? "플레이리스트로 돌아가기" : "방송 준비로 돌아가기"}</button>
          </div>
        ) : <span style={{ color: CHROME_MUTED }}>곡을 찾을 수 없어요.</span>}
      </div>
    );
  }

  return (
    <div ref={fitConcertReader} className="performance concert-stage book-focus min-h-screen flex flex-col" data-focus={focusLyrics} style={bookStyle}>
      {/* 상단 바 */}
      {rehearsal && <p className="px-5 pt-4 text-center text-sm font-medium" style={{ color: CHROME_TEXT }}>리허설 · OBS 송출 꺼짐</p>}
      <div className="stage-nav">
        <button
          onClick={exitConcert}
          className="flex items-center gap-1 text-[13px] py-1.5 pr-2"
          style={{ color: CHROME_MUTED }}
        >
          <ChevronLeft className="h-4 w-4" /> 종료
        </button>
        <div className="concert-tools">
          <button type="button" className="concert-focus" aria-pressed={focusLyrics} aria-keyshortcuts="F"
            aria-label={focusLyrics ? "기본 화면" : "가사 집중"} title="가사 집중 전환 (F)" onClick={() => setFocusLyrics(value => !value)}>
            {focusLyrics ? <ListMusic size={17}/> : <ScanText size={17}/>}
            {focusLyrics ? "기본 화면" : "가사 집중"}<kbd>F</kbd>
          </button>
          <div className="concert-scale" role="group" aria-label={focusLyrics ? "집중 화면 가사 크기" : "기본 화면 가사 크기"}>
            <button type="button" disabled={sizeIndex === 0} aria-label="가사 작게" onClick={() => stepSize(-1)}><Minus size={16}/></button>
            <output>{["작게", "보통", "크게", "아주 크게"][sizeIndex]}</output>
            <button type="button" disabled={sizeIndex === FONT_SIZE_ORDER.length - 1} aria-label="가사 크게" onClick={() => stepSize(1)}><Plus size={16}/></button>
          </div>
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
          <span className="stage-count">
            {requested ? "신청곡" : "공연 순서"}　{index + 1} / {total}
            <progress aria-label="플레이리스트 순서" value={index + 1} max={total}/>
          </span>
        </div>
      </div>

      <header className="stage-heading">
        {chapterBook && <ChzzkRequests key={"chat-"+chapterBook} compact bookId={chapterBook}/> }

        <div className="concert-heading-row">
          <div className="concert-title">
            <h1>{song.title}</h1>
            <p>{song.artist}</p>
          </div>
          {(chapterBook || directBook) && <div className="stage-recording" role="group" aria-label="방송 및 공연 기록">
            {chapterBook && <BroadcastChapters songs={songs} key={chapterBook} book={chapterBook} track={song} />}
            {directBook && <RecordPerformance external={timer.available} key={playerContainerId} bookId={directBook} onComplete={recorder.mark} />}
          </div>}
        </div>
          {rehearsal && ownerId && song.ownerId === ownerId && canManageBook(currentUser, ownerId) && (
            <div className="mt-3">
              <RehearsalFollowUpEditor key={`${ownerId}:${song.id}`} ownerId={ownerId} songId={song.id} backgroundColor={design.backgroundColor} />
            </div>
          )}

          {requested && <p role="status" className="my-2 text-sm font-semibold" style={{ color: CHROME_TEXT }}>신청곡 · {requested.request.requesterName}</p>}
          {nextTitle && <p className="stage-next">{cueLabel} · {nextTitle}</p>}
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

      </header>
      <div className="stage-grid">
        <div className="stage-rail">
          {song.youtubeVideoId && <div className="stage-media">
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
              <div key={playerContainerId} className="aspect-video w-full max-w-3xl rounded-lg overflow-hidden mb-6">
                <div id={playerContainerId} className="w-full h-full" />
              </div>
            )
          ) : null}

            {!playbackError && <Transport player={player} />}
            {!playbackError && isSynced && !auto.applied && (
              <div className="concert-sync" role="group" aria-label="가사 싱크 보정">
                <span>가사 싱크</span>
                <button type="button" onClick={() => lyricOffset.nudge(-1)} aria-label={`가사 ${OFFSET_STEP_SEC}초 빠르게`}>−{OFFSET_STEP_SEC}초</button>
                <output aria-live="polite">{formatOffsetSec(offsetSec)}</output>
                <button type="button" onClick={() => lyricOffset.nudge(1)} aria-label={`가사 ${OFFSET_STEP_SEC}초 늦게`}>+{OFFSET_STEP_SEC}초</button>
                <button type="button" aria-label="가사 싱크 초기화" disabled={!offsetSec} onClick={lyricOffset.reset}><RotateCcw size={15}/></button>
                <small>가사가 늦으면 −, 빠르면 + · 이 브라우저에 곡별 저장</small>
              </div>
            )}
          </div>}
          {song.chords && (
            <pre
              className={`whitespace-pre-wrap break-words font-mono mb-5 leading-relaxed ${CONCERT_CHORDS_SCALE[chordsIndex]}`}
              style={{ color: ACCENT }}
            >
              {displayedChords}
            </pre>
          )}

        <aside data-reserved={Boolean(scheduled)} ref={queueRef} className="stage-queue hidden lg:block" aria-label="공연 진행">
          <div className="space-y-4">
            {showRequestPanel && ownerId && (
              <>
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
            <div className="stage-order">
              <h2 className="concert-order-title">공연 순서 <span>총 {total}곡</span></h2>
              <div className="flex flex-col gap-1">
                {playlistSongIds.map((sid, i) => {
                  const s = songs.find((x) => x.id === sid);
                  if (!s) return null;
                  const isCurrent = i === index && !requested;
                  const cue = isCurrent ? "현재" : i === index + 1 ? (requested || scheduled ? "복귀" : "다음") : null;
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
                      className="flex items-center text-left rounded-lg px-3 py-2"
                      style={{
                        backgroundColor: isCurrent ? CHROME_SURFACE : "transparent",
                        color: isCurrent ? CHROME_TEXT : CHROME_MUTED,
                        opacity: i < index && !isCurrent ? 0.5 : 1,
                        fontWeight: isCurrent ? 600 : 400,
                      }}
                    >
                      <span className="tabular-nums mr-3">{String(i + 1).padStart(2, "0")}</span>
                      {cue && <span className="concert-order-cue">{cue}</span>}
                      <span className="truncate">{s.title}</span>
                      <span className="ml-auto max-w-[42%] truncate pl-3 text-xs" style={{ color: CHROME_MUTED }}>{s.artist}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        </aside>
        </div>
        <div className="stage-main">
          <AutoLyricsBar auto={auto} currentTime={currentTime} mrDuration={duration} />
          {timer.available && <ExternalLyrics timer={timer} onStart={chapterBook && song ? () => markTrack(chapterBook, song, Date.now(), "external") : undefined}/>}
          <StageLyrics reading={reading} key={playerContainerId} lines={previewLines} index={currentLineIndex} synced={isSynced} translation={translation}
            font={`${CONCERT_LYRICS_SCALE[sizeIndex]} ${LYRICS_FONT_FAMILY_CLASS[preferences.fontFamily] ?? ""}`}
            color={hasLowTextContrast(design.textColor, design.backgroundColor) ? CHROME_TEXT : design.textColor} />
        </div>
      </div>

      {/* 하단 컨트롤 바 — 모바일/PC 공통, 큰 터치 영역 */}
      <div
        className="stage-footer fixed bottom-0 left-0 right-0 border-t px-5 py-3"
        style={{ backgroundColor: design.backgroundColor, borderColor: CHROME_BORDER }}
      >
        {scheduled && waitingForRequest && (
          <p role="status" className="mb-2 text-center text-sm font-semibold" style={{ color: CHROME_TEXT }}>
            예정곡이 끝났어요. 준비되면 예약 신청곡을 시작하세요.
          </p>
        )}
        <div className="concert-dock">
          <div className="concert-cue">
            <span>{requested ? "신청곡" : rehearsal ? "리허설" : "현재 곡"} · {song.artist}</span>
            <strong title={song.title}>{song.title}</strong>
          </div>
          <div className="concert-controls">
            <button
              type="button"
              onClick={goPrev}
              disabled={index === 0 || pending || Boolean(requested)}
              className="flex-1 max-w-[160px] rounded-xl py-3.5 border disabled:opacity-30 flex items-center justify-center gap-1.5"
              style={{ borderColor: CHROME_BORDER, color: CHROME_TEXT }}
              aria-label="이전 곡" aria-keyshortcuts="ArrowLeft P"
            >
              <ChevronLeft className="h-4 w-4" /> 이전 곡 <kbd>P</kbd>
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
              className={`flex-1 rounded-xl border border-transparent py-3.5 flex items-center justify-center gap-1.5 font-medium disabled:opacity-50 ${insertion ? "max-w-[220px]" : "max-w-[160px]"}`}
              style={{ backgroundColor: ACCENT, color: "var(--book-accent-foreground)" }}
              aria-label={nextLabel} aria-keyshortcuts="ArrowRight N"
            >
              {/* 마지막 곡에서 누르면 "공연 종료" 화면으로 넘어가므로, 실수로 누르지 않게 라벨로 알려준다 */}
              {pending ? "처리 중…" : scheduled || requested ? nextLabel : index + 1 >= total ? "마치기" : "다음 곡"} <kbd>N</kbd> <ChevronRight className="h-4 w-4" />
            </button>
          </div>
          <div className="concert-cue concert-upcoming">
            <span>{upcoming ? cueLabel + " · " + upcoming.artist : "공연 순서"}</span>
            <strong title={nextTitle}>{nextTitle ?? (requested ? "신청곡 후 종료" : "마지막 곡")}</strong>
            <SkipForward size={20} aria-hidden="true"/>
          </div>
        </div>
      </div>
    </div>
  );
}
