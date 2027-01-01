import { useSongReading } from "../hooks/useSongReading";
import { ChzzkRequests } from "../components/ChzzkRequests";
import { BroadcastChapters } from "../components/BroadcastChapters";
import { markTrack } from "../services/markTrack";
import { FONT_SIZE_ORDER, CHORDS_SCALE_CLASS, LYRICS_SCALE_CLASS, LYRICS_FONT_FAMILY_CLASS } from "../utils/readingStyle";
import { RecordPerformance } from "../components/song/RecordPerformance";
import { usePerformanceRecorder } from "../hooks/useDirectPlays";
import { useCallback, useEffect, useMemo, useState } from "react";
import { notify } from "../components/ui/feedback";
import { bookListTarget } from "../utils/bookListNavigation";
import { useLocation, useNavigate, useParams, useSearchParams } from "react-router-dom";
import {
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Minus,
  Plus,
  Eye,
  EyeOff,
  Lock,
  LockOpen,
  ScanText,
  ListMusic,
  ArrowUp,
  GripHorizontal,
  RotateCcw,
  SlidersHorizontal,
} from "lucide-react";
import type { Song, SongFormInput } from "../types/song";
import { songToInput } from "../utils/songInput";
import { canManageBook } from "../utils/permissions";
import { parseLyrics, hasTimestamps, findCurrentLyricIndex } from "../utils/lyrics";
import { transposeChordsText } from "../utils/transpose";
import { useYouTubePlayer } from "../hooks/useYouTubePlayer";
import { useFloatingPlayerLayout } from "../hooks/useFloatingPlayerLayout";
import { FLOAT_FOOTER_H, FLOAT_HEADER_H, videoHeight } from "../utils/floatingPlayer";
import { useAuth } from "../hooks/useAuth";
import { useFavorites } from "../hooks/useFavorites";
import { usePlaylistSongIds } from "../hooks/usePlaylists";
import { useWakeLock } from "../hooks/useWakeLock";
import { usePreferences } from "../hooks/usePreferences";
import { getChromeCssVars, getChromeTones, isLightBackground, hasLowTextContrast } from "../utils/color";
import { RehearsalFollowUpEditor } from "../components/song/RehearsalFollowUpEditor";
import { FavoriteButton } from "../components/song/FavoriteButton";
import { useLyricPlayback } from "../hooks/useExternalClock";
import { ExternalLyrics, StageArtist, StageLyrics, Transport } from "../components/song/Performance";
import { useLivePublisher } from "../hooks/useLivePublisher";
import { useRequesterName } from "../hooks/useRequesterName";
import { useAccountLiveKey } from "../hooks/useAccountLiveKey";
import { anchorOffset, formatOffsetSec } from "../lyrics/lyricOffset";
import { useLyricOffset } from "../hooks/useLyricOffset";
import { useLyricTranslation } from "../hooks/useLyricTranslation";
import { useAutoLyrics } from "../hooks/useAutoLyrics";
import { AutoLyricsBar } from "../components/song/AutoLyricsBar";
import { buildLiveLyrics, buildLiveQueue, toLiveSong, type LiveStateInput } from "../utils/liveBroadcast";

interface SongModePageProps {
  songs: Song[];
  loading?: boolean;
  /** 가사 저장(후보 적용) — 노래책 소유자만 쓴다 */
  onUpdate?: (id: string, input: SongFormInput) => Promise<Song | null>;
}

// index 0~3 = sm/md/lg/xl, Settings 페이지의 FontSize와 순서를 맞춘다.
function clampIndex(i: number): number {
  return Math.max(0, Math.min(FONT_SIZE_ORDER.length - 1, i));
}

export function SongModePage({ songs, loading, onUpdate }: SongModePageProps) {
  const { ownerId, id } = useParams();
  const navigate = useNavigate();
  const { state } = useLocation();
  const [searchParams] = useSearchParams();
  const rehearsal = searchParams.get("rehearsal") === "1";
  const rehearsalLobby = `/books/${ownerId}/broadcast-prep`;
  const rehearsalQuery = rehearsal ? "&rehearsal=1" : "";
  const playlistId = searchParams.get("playlist") ?? undefined;
  const requestId = searchParams.get("request");
  const rawSong = songs.find((s) => s.id === id);
  // 저장된 싱크 가사가 없으면 가사를 자동으로 찾아 싱크한 결과를 "song"으로 쓴다 (저장된 데이터는 바뀌지 않고, 이후 흐름은 기존 LRC 경로 그대로)
  const { profile: currentUser } = useAuth();
  const canSaveLyrics = canManageBook(currentUser, ownerId) && Boolean(onUpdate);
  const saveLyrics = useCallback(
    async (lyrics: string) => {
      if (!rawSong || !onUpdate) throw new Error("저장할 수 없어요");
      const saved = await onUpdate(rawSong.id, songToInput(rawSong, lyrics));
      if (!saved) throw new Error("곡을 찾지 못했어요");
    },
    [rawSong, onUpdate]
  );
  const auto = useAutoLyrics(rawSong, { save: canSaveLyrics ? saveLyrics : undefined });
  const song = auto.song;
  const { favoriteIds, toggle: toggleFavorite } = useFavorites(currentUser?.id);
  const { songIds: playlistSongIds } = usePlaylistSongIds(playlistId);
  const wakeLock = useWakeLock();
  const { preferences } = usePreferences(currentUser?.id);
  const tones = getChromeTones(preferences.backgroundColor);

  // 세션 한정 임시 조정치 (+/- 버튼). 저장된 기본값(preferences)에 상대적으로 적용되고,
  // 이 화면을 벗어나면 사라진다 — "내 설정"에서 바꾼 기본값 자체는 건드리지 않는다.
  const [fontStepOffset, setFontStepOffset] = useState(0);
  const baseSize = clampIndex(FONT_SIZE_ORDER.indexOf(preferences.lyricsFontSize));
  const reading = useSongReading(currentUser?.id, ownerId, song?.ownerId === ownerId ? song?.id : undefined,
    clampIndex(baseSize + fontStepOffset), clampIndex(baseSize + 1));
  const [showChords, setShowChords] = useState(true);
  const [focusLyrics, setFocusLyrics] = useState(false);
  const [showPlaybackSettings, setShowPlaybackSettings] = useState(false);
  const [transposeSteps, setTransposeSteps] = useState(0);

  const savedLines = useMemo(() => parseLyrics(song?.lyrics), [song?.lyrics]);
  const { lines: lyricLines, previewLines, control: translation } = useLyricTranslation(song?.id, savedLines, currentUser && currentUser.id === ownerId ? ownerId : undefined);
  const timed = hasTimestamps(lyricLines);
  const isInPlaylist = Boolean(playlistId) && playlistSongIds.length > 0;

  function goToNextInPlaylist() {
    if (!playlistId || !song) return;
    const idx = playlistSongIds.indexOf(song.id);
    if (idx === -1 || idx + 1 >= playlistSongIds.length) return; // 마지막 곡이면 그대로 멈춤
    navigate(`/books/${ownerId}/songs/${playlistSongIds[idx + 1]}/sing?playlist=${playlistId}${rehearsalQuery}`);
  }

  function goToPrevInPlaylist() {
    if (!playlistId || !song) return;
    const idx = playlistSongIds.indexOf(song.id);
    if (idx <= 0) return; // 첫 곡이면 그대로 멈춤
    navigate(`/books/${ownerId}/songs/${playlistSongIds[idx - 1]}/sing?playlist=${playlistId}${rehearsalQuery}`);
  }

  // 방송 키를 계정 단위로 맞춘다 (소유자만) — 다른 기기에서 열어도 같은 OBS URL로 방송된다
  useAccountLiveKey(ownerId, !rehearsal && Boolean(currentUser && currentUser.id === ownerId));

  // 방송용 단축키: N = 다음 곡, P = 이전 곡 (플레이리스트로 실행 중일 때). 입력창에 타이핑 중이거나 Ctrl/Alt/Cmd와 함께면 무시.
  // Space(재생/일시정지)는 기존 YouTube 훅이 재생 제어를 노출하지 않아서 구현하지 않았다.
  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (e.ctrlKey || e.metaKey || e.altKey || e.repeat || e.isComposing || e.defaultPrevented ||
          document.querySelector('dialog[open], [role="dialog"][aria-modal="true"]')) return;
      const t = e.target as HTMLElement | null;
      if (t && (t.tagName === "INPUT" || t.tagName === "TEXTAREA" || t.tagName === "SELECT" || t.isContentEditable)) return;
      if (e.code === "KeyF" && !e.shiftKey) setFocusLyrics(value => !value);
      if (e.key === "Escape") setFocusLyrics(false);
      if (!isInPlaylist) return;
      if (e.key === "n" || e.key === "N") goToNextInPlaylist();
      else if (e.key === "p" || e.key === "P") goToPrevInPlaylist();
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
    // goTo* 는 매 렌더 새로 만들어지므로, 최신 곡/목록을 보도록 의존성에 현재 곡과 목록을 둔다
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isInPlaylist, song?.id, playlistSongIds, playlistId, ownerId, rehearsalQuery]);

  const playerContainerId = song ? `songmode-yt-player-${song.id}` : "songmode-yt-player";
  // 영상이 있는 곡은 항상 IFrame Player API를 쓴다 — 재생 가능 여부(onError)를
  // 감지하려면 정적 iframe이 아니라 이 방식이어야 한다. 가사 싱크/연속재생 여부와 무관.
  const directBook = ownerId && currentUser?.id === ownerId && song?.ownerId === ownerId &&
    !rehearsal && !searchParams.has("request") ? ownerId : undefined;
  const chapterBook = ownerId && currentUser?.id === ownerId && song?.ownerId === ownerId && !rehearsal ? ownerId : undefined;
  const recorder = usePerformanceRecorder(directBook, song?.id, playerContainerId);
  const player = useYouTubePlayer(
    playerContainerId,
    song?.youtubeVideoId,
    Boolean(song?.youtubeVideoId),
    covered => {
      recorder.ended(covered);
      goToNextInPlaylist();
    },
    chapterBook && song ? time => markTrack(chapterBook,song,time) : undefined
  );
  const { duration, playbackError } = player;
  const { timer, currentTime, phase, seekCount, getNow, getRate } = useLyricPlayback(
    player, song && timed && !song.youtubeVideoId ? JSON.stringify([ownerId, playerContainerId, rehearsal]) : undefined
  );
  const isSynced = timed && (Boolean(song?.youtubeVideoId) || timer.active);
  // 곡별 가사 싱크 보정(이 브라우저에 저장). 자동 찾은 가사는 기존 "싱크 보정(warp)"이 이미 시간표에 반영돼 있으니 중복 적용하지 않는다.
  const lyricOffset = useLyricOffset(song?.id);
  const offsetSec = timer.available || auto.applied ? 0 : lyricOffset.offset;
  // "현재 부분이 싱크 시작": 노래가 지금 부르는 가사 줄을 골라 누르면, 그 줄의 원래 시간과 현재 재생 시간의 차이로 전체 가사를 한 번에 옮긴다
  const [anchorMode, setAnchorMode] = useState(false);
  const [anchorIdx, setAnchorIdx] = useState<number | null>(null);
  const [anchorMsg, setAnchorMsg] = useState("");
  const currentLineIndex = isSynced ? findCurrentLyricIndex(lyricLines, currentTime - offsetSec) : -1;

  const requesterName = useRequesterName(currentUser && currentUser.id === ownerId ? requestId : null, song?.id, ownerId);

  // 방송 오버레이로 현재 상태 내보내기 (곡/가사 줄이 바뀔 때만 전송, 화면을 벗어나면 자동으로 지움)
  const liveState = useMemo<LiveStateInput | null>(() => {
    if (!song || !ownerId) return null;
    const idx = playlistId ? playlistSongIds.indexOf(song.id) : -1;
    const inPlaylist = idx >= 0;
    const { lines, lineIndex, pron, trans, times } = buildLiveLyrics(isSynced ? lyricLines : [], currentLineIndex, offsetSec);
    return {
      bookId: ownerId,
      mode: "song",
      song: toLiveSong(song, requesterName),
      lines,
      ...(pron ? { pron } : {}),
      ...(trans ? { trans } : {}),
      lineIndex,
      synced: isSynced,
      // 실제 플레이어가 알려 준 상태만 보낸다 (이벤트가 아직 없으면 보내지 않는다 → 오버레이는 상태 표시 생략)
      ...(phase !== "idle" ? { playback: phase === "playing" ? ("playing" as const) : phase === "buffering" ? ("waiting" as const) : ("paused" as const) } : {}),
      ...(isSynced ? { times, off: offsetSec, seek: seekCount } : {}),
      index: inPlaylist ? idx : 0,
      total: inPlaylist ? playlistSongIds.length : 0,
      queue: inPlaylist ? buildLiveQueue(playlistSongIds, songs) : [],
    };
  }, [song, ownerId, playlistId, playlistSongIds, songs, lyricLines, isSynced, currentLineIndex, requesterName, offsetSec, phase, seekCount]);
  const liveClock = useCallback((): { pos: number; rate: number } | null => {
    const t = getNow();
    return t === undefined ? null : { pos: t, rate: getRate() };
  }, [getNow, getRate]);
  useLivePublisher(liveState, liveClock, !rehearsal);

  useEffect(() => {
    setAnchorMode(false);
    setAnchorIdx(null);
    setAnchorMsg("");
  }, [song?.id]);
  const applyAnchor = () => {
    const line = anchorIdx !== null ? lyricLines[anchorIdx] : undefined;
    const now = getNow();
    if (!line || line.time === null || now === undefined) {
      setAnchorMsg(now === undefined ? "영상이 아직 준비되지 않았어요" : "가사 줄을 먼저 눌러 골라 주세요");
      return;
    }
    if (auto.applied) {
      // 자동 찾은 가사: 화면에 보이는 줄 시간(기존 보정 포함)을 지금으로 옮기도록 기존 보정에 차이를 더한다
      const ok = auto.shiftWarp(Math.round((now - line.time) * 10) / 10);
      setAnchorMsg(ok ? "선택한 줄이 지금 시작하도록 맞췄어요" : "값이 너무 커서 맞출 수 없어요");
    } else {
      const v = anchorOffset(line.time, now);
      if (v === null) {
        setAnchorMsg("값이 너무 커서 맞출 수 없어요 (±120초 이내만 가능)");
        return;
      }
      lyricOffset.set(v);
      setAnchorMsg(`전체 가사를 ${formatOffsetSec(v)}로 맞췄어요 (선택한 줄 원래 ${Math.floor(line.time / 60)}:${String(Math.floor(line.time % 60)).padStart(2, "0")} → 지금 ${Math.floor(now / 60)}:${String(Math.floor(now % 60)).padStart(2, "0")})`);
    }
    setAnchorMode(false);
  };

  const lightBg = isLightBackground(preferences.backgroundColor);

  // 플로팅 플레이어: 원래 영상 자리(slot)가 화면에서 벗어나면, 같은 플레이어 요소를 CSS로 화면 구석에 띄운다.
  // iframe을 DOM에서 옮기거나 복제하지 않으므로 재생 위치/음소거/재생 상태가 그대로 유지되고 영상이 두 번 재생되지 않는다.
  const [slotEl, setSlotEl] = useState<HTMLDivElement | null>(null);
  const [slotVisible, setSlotVisible] = useState(true);
  useEffect(() => {
    if (!slotEl || typeof IntersectionObserver === "undefined") {
      setSlotVisible(true);
      return;
    }
    const io = new IntersectionObserver(([entry]) => setSlotVisible(entry.isIntersecting), { threshold: 0 });
    io.observe(slotEl);
    return () => io.disconnect();
  }, [slotEl]);
  const floating = Boolean(slotEl) && !slotVisible;
  const float = useFloatingPlayerLayout(floating);

  // 임베드 재생이 불가능한 영상이면 검은 화면/먹통 상태로 SongMode에 머물지 않는다.
  // 현재 탭은 Songbook Manager에 남기고, YouTube 원본은 새 탭에서 연다.
  // (비동기 콜백에서 호출하는 window.open은 브라우저에 따라 팝업 차단될 수 있어서,
  //  차단됐을 경우를 대비해 화면에 수동으로 누를 수 있는 링크도 함께 보여준다.)
  useEffect(() => {
    if (!rehearsal && playbackError && song?.youtubeVideoId && ownerId) {
      const url = `https://www.youtube.com/watch?v=${song.youtubeVideoId}`;
      const opened = window.open(url, "_blank", "noopener,noreferrer");
      if (opened) {
        navigate(`/books/${ownerId}/songs/${song.id}`, { replace: true, state });
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [playbackError, song?.youtubeVideoId, ownerId, rehearsal]);

  if (loading) {
    return (
      <div
        className={`min-h-screen flex items-center justify-center text-sm ${tones.muted}`}
        style={{ backgroundColor: preferences.backgroundColor }}
      >
        불러오는 중...
      </div>
    );
  }

  if (!song) {
    return (
      <div
        className="min-h-screen flex flex-col items-center justify-center text-center px-6"
        style={{ backgroundColor: preferences.backgroundColor }}
      >
        <p className={`${tones.base} text-sm`}>곡을 찾을 수 없어요.</p>
        <button
          onClick={() => navigate(rehearsal ? { pathname: rehearsalLobby } : bookListTarget(ownerId, state), { replace: true })}
          className="mt-3 text-amber-500 text-sm"
        >
          목록으로 돌아가기
        </button>
      </div>
    );
  }

  const lyricsIndex = reading.size;
  const chordOffset = reading.available && !reading.pinned ? lyricsIndex - baseSize : fontStepOffset;
  const chordsIndex = clampIndex(FONT_SIZE_ORDER.indexOf(preferences.chordsFontSize) + chordOffset);
  const displayedChords = transposeChordsText(song.chords, transposeSteps);

  return (
    <div
      className="performance solo-stage book-focus min-h-screen" data-focus={focusLyrics}
      style={{
        ...getChromeCssVars(preferences.backgroundColor),
        "--book-background": preferences.backgroundColor,
        "--stage-accent-ink": "var(--book-accent)",
        "--book-accent": lightBg ? "#9e4608" : "#ffc45c",
        "--book-accent-foreground": lightBg ? "#fff" : "#15111a",
        backgroundColor: preferences.backgroundColor,
      } as React.CSSProperties}
    >
      <div className="stage-nav">
        <button
          onClick={() =>
            navigate(
              rehearsal
                ? { pathname: rehearsalLobby, search: new URLSearchParams({ song: song.id }).toString() }
                : playlistId
                ? `/books/${ownerId}/playlists/${playlistId}`
                : `/books/${ownerId}/songs/${song.id}`,
              { state }
            )
          }
          className={`flex items-center text-sm gap-1 shrink-0 ${tones.base}`}
          aria-label="뒤로가기"
          title="돌아가기"
        >
          <ChevronLeft size={18} /> 돌아가기
        </button>
        <div className="concert-tools">
          <span className="solo-meta">{[song.key && "Key " + song.key, song.bpm ? song.bpm + " BPM" : "",
            song.difficulty ? "★".repeat(song.difficulty) + "☆".repeat(5 - song.difficulty) : ""].filter(Boolean).join(" · ")}</span>
          <button type="button" className="concert-focus" aria-pressed={focusLyrics} aria-keyshortcuts="F"
            aria-label={focusLyrics ? "기본 화면" : "가사 집중"} onClick={() => setFocusLyrics(v => !v)}>
            {focusLyrics ? <ListMusic size={17}/> : <ScanText size={17}/>}
            {focusLyrics ? "기본 화면" : "가사 집중"}<kbd>F</kbd>
          </button>
        </div>
      </div>

      <header className="stage-heading">
        {chapterBook && <ChzzkRequests key={"chat-"+chapterBook} compact bookId={chapterBook}/> }

        {rehearsal && <p className={`mb-2 text-sm font-medium ${tones.strong}`}>리허설 · OBS 송출 꺼짐</p>}
        <div className="concert-heading-row">
        <div className="concert-title">
        <div className="flex items-start justify-between gap-3 mb-1">
          <h1 className={`text-[26px] font-semibold font-serif min-w-0 [overflow-wrap:anywhere] ${tones.strong}`}>
            {song.title}
          </h1>
          <div className="shrink-0 -mt-1 -mr-2">
            <FavoriteButton
              active={currentUser ? favoriteIds.has(song.id) : false}
              onToggle={() => {
                if (!currentUser) {
                  notify("즐겨찾기는 로그인 후에 쓸 수 있어요.", "info");
                  return;
                }
                toggleFavorite(song.id);
              }}
              colorClassName={tones.base}
            />
          </div>
        </div>
        <StageArtist artist={song.artist} external={timer.active} phase={phase} mode={rehearsal ? "리허설" : "노래 부르기"}/>
        </div>
        {(chapterBook || directBook) && <div className="stage-recording" role="group" aria-label="방송 및 공연 기록">
          {chapterBook && <BroadcastChapters songs={songs} key={chapterBook} book={chapterBook} track={song} />}
          {directBook && <RecordPerformance external={timer.available} key={playerContainerId} bookId={directBook} onComplete={recorder.mark} />}
        </div>}
        </div>
        {rehearsal && ownerId && song.ownerId === ownerId && canManageBook(currentUser, ownerId) && (
          <div className="mt-2">
            <RehearsalFollowUpEditor key={`${ownerId}:${song.id}`} ownerId={ownerId} songId={song.id} backgroundColor={preferences.backgroundColor} />
          </div>
        )}
      </header>

      <div className="stage-options flex flex-wrap items-center gap-2" data-anchor={anchorMode}>
        <button
          type="button"
          onClick={() => setShowPlaybackSettings((open) => !open)}
          aria-expanded={showPlaybackSettings}
          aria-controls="song-playback-settings"
          className={`inline-flex min-h-11 items-center gap-1.5 rounded-full border px-3 text-[13px] font-medium lg:hidden ${tones.chipBg} ${tones.chipBorder} ${tones.strong}`}
        >
          <SlidersHorizontal className="size-3.5" aria-hidden="true" />
          가사·재생 설정
          <ChevronDown className={`size-3.5 ${showPlaybackSettings ? "rotate-180" : ""}`} aria-hidden="true" />
        </button>
        {song.chords && (
          <button
            type="button"
            onClick={() => setShowChords((v) => !v)}
            title={showChords ? "코드 숨기기" : "코드 표시하기"}
            aria-pressed={showChords}
            className={`flex items-center gap-1.5 text-[12px] px-3 py-1.5 rounded-full border ${
              showChords ? `${tones.chipBg} ${tones.chipBorder} ${tones.base}` : `${tones.muted} border-transparent`
            }`}
          >
            {showChords ? <Eye className="h-3.5 w-3.5" /> : <EyeOff className="h-3.5 w-3.5" />}
            코드
          </button>
        )}

        {isInPlaylist && (
          <div className="flex items-center gap-1.5 ml-auto shrink-0">
            <button
              type="button"
              onClick={goToPrevInPlaylist}
              disabled={playlistSongIds.indexOf(song.id) <= 0}
              className={`p-2 rounded-full border disabled:opacity-30 ${tones.chipBg} ${tones.chipBorder} ${tones.base}`}
              aria-label="이전 곡"
              title="이전 곡"
            >
              <ChevronLeft className="h-3.5 w-3.5" />
            </button>
            <span className={`text-[12px] ${tones.muted}`}>
              {playlistSongIds.indexOf(song.id) + 1} / {playlistSongIds.length}
            </span>
            <button
              type="button"
              onClick={goToNextInPlaylist}
              disabled={playlistSongIds.indexOf(song.id) + 1 >= playlistSongIds.length}
              className={`p-2 rounded-full border disabled:opacity-30 ${tones.chipBg} ${tones.chipBorder} ${tones.base}`}
              aria-label="다음 곡"
              title="다음 곡"
            >
              <ChevronRight className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              onClick={() =>
                navigate(`/books/${ownerId}/playlists/${playlistId}/concert?start=${song.id}${rehearsalQuery}`)
              }
              className={`text-[12px] px-3 py-1.5 rounded-full border ${tones.chipBg} ${tones.chipBorder} ${tones.base}`}
              title="이 플레이리스트를 공연 모드로 보기"
            >
              🎤 공연 모드
            </button>
          </div>
        )}
        <div
          id="song-playback-settings"
          role="group"
          aria-label="가사·재생 설정"
          className={`basis-full flex-wrap items-center gap-2 ${showPlaybackSettings ? "flex" : "hidden"} lg:flex`}
        >
          <div
            className={`flex items-center gap-1 rounded-full border px-1 py-1 ${tones.chipBg} ${tones.chipBorder}`}
            title={reading.pinned ? "이 곡의 가사 크기 저장" : "글자 크기 · 기본값은 내 설정에서 변경"}
          >
            <button
              type="button"
              onClick={() => reading.available ? reading.resize(-1) : setFontStepOffset((v) => v - 1)}
              disabled={lyricsIndex === 0}
              className={`p-2 disabled:opacity-30 ${tones.base}`}
              aria-label="글자 작게"
              title="글자 작게"
            >
              <Minus className="h-3.5 w-3.5" />
            </button>
            <span className="px-1 min-w-14 text-center text-sm" aria-live="polite">
              {["작게", "보통", "크게", "아주 크게"][lyricsIndex]}
            </span>
            <button
              type="button"
              onClick={() => reading.available ? reading.resize(1) : setFontStepOffset((v) => v + 1)}
              disabled={lyricsIndex === FONT_SIZE_ORDER.length - 1}
              className={`p-2 disabled:opacity-30 ${tones.base}`}
              aria-label="글자 크게"
              title="글자 크게"
            >
              <Plus className="h-3.5 w-3.5" />
            </button>
          </div>

          {isSynced && !timer.available && !auto.applied && (
            <div
              className={`flex items-center gap-1 rounded-full border px-1 py-1 ${tones.chipBg} ${tones.chipBorder}`}
              role="group"
              aria-label="가사 싱크 보정"
              title="가사가 영상보다 빠르거나 느리면 맞춰 주세요 (이 곡의 보정값은 이 브라우저에 저장돼요)"
              data-testid="lyric-offset"
            >
              <button type="button" onClick={() => lyricOffset.nudge(-1)} className={`px-2.5 py-1.5 text-[12px] ${tones.base}`} aria-label="가사 0.5초 빠르게" data-testid="offset-minus">
                −0.5
              </button>
              <button
                type="button"
                onClick={lyricOffset.reset}
                className={`px-1.5 py-1.5 text-[12px] min-w-[3.6rem] text-center ${lyricOffset.offset === 0 ? tones.muted : `${lightBg ? "text-amber-700" : "text-amber-500"} font-semibold`}`}
                aria-label="보정 초기화 (0초)"
                title="눌러서 0초로 초기화"
                data-testid="offset-value"
              >
                {formatOffsetSec(lyricOffset.offset)}
              </button>
              <button type="button" onClick={() => lyricOffset.nudge(1)} className={`px-2.5 py-1.5 text-[12px] ${tones.base}`} aria-label="가사 0.5초 늦게" data-testid="offset-plus">
                +0.5
              </button>
            </div>
          )}

          {isSynced && !timer.available && (
            <button
              type="button"
              onClick={() => {
                setAnchorMsg("");
                setAnchorIdx(!anchorMode && currentLineIndex >= 0 ? currentLineIndex : null);
                setAnchorMode((v) => !v);
              }}
              aria-pressed={anchorMode}
              data-testid="anchor-toggle"
              title="지금 부르는 가사 줄을 골라, 전체 가사 타이밍을 한 번에 맞춰요"
              className={`text-[12px] px-3 py-1.5 rounded-full border ${anchorMode ? `${tones.chipBg} ${tones.chipBorder} ${tones.base}` : `${tones.muted} border-transparent`}`}
            >
              싱크 맞추기
            </button>
          )}
          {song.chords && (
            <div
              className={`flex items-center gap-1 rounded-full border px-1 py-1 ${tones.chipBg} ${tones.chipBorder}`}
              title="코드 이조 (화면 표시만 바뀌고, MR 실제 음정은 그대로예요)"
            >
              <button
                type="button"
                onClick={() => setTransposeSteps((v) => Math.max(-6, v - 1))}
                className={`p-2 ${tones.base}`}
                aria-label="반키 내리기"
                title="반키 내리기"
              >
                <Minus className="h-3.5 w-3.5" />
              </button>
              <span className={`text-[12px] px-1 w-8 text-center ${tones.muted}`} aria-live="polite">
                {transposeSteps > 0 ? `+${transposeSteps}` : transposeSteps}
              </span>
              <button
                type="button"
                onClick={() => setTransposeSteps((v) => Math.min(6, v + 1))}
                className={`p-2 ${tones.base}`}
                aria-label="반키 올리기"
                title="반키 올리기"
              >
                <Plus className="h-3.5 w-3.5" />
              </button>
            </div>
          )}

          {wakeLock.isSupported && (
            <button
              type="button"
              onClick={wakeLock.toggle}
              aria-pressed={wakeLock.enabled}
              title={
                wakeLock.enabled
                  ? "화면 유지 중 — 노래 부르는 동안 화면이 꺼지지 않아요"
                  : "화면 유지 — 켜면 노래 부르는 동안 화면이 자동으로 꺼지지 않아요"
              }
              className={`flex items-center gap-1.5 text-[12px] px-3 py-1.5 rounded-full border ${
                wakeLock.enabled
                  ? "bg-amber-400/15 border-amber-400/40 text-amber-500"
                  : `${tones.chipBg} ${tones.chipBorder} ${tones.base}`
              }`}
            >
              {wakeLock.enabled ? (
                <LockOpen className="h-3.5 w-3.5" />
              ) : (
                <Lock className="h-3.5 w-3.5" />
              )}
              {wakeLock.enabled ? "화면 유지 중" : "화면 유지"}
            </button>
          )}
        </div>
        {isSynced && !timer.available && anchorMode && (
          <div className={`basis-full flex flex-wrap items-center gap-2 rounded-lg border px-3 py-2 ${tones.chipBg} ${tones.chipBorder}`} data-testid="anchor-panel">
            <span className={`text-[12px] ${tones.base}`}>지금 노래가 나오는 가사 줄을 눌러 고른 뒤, 아래 버튼을 눌러 주세요. 모든 줄이 같은 만큼 함께 움직여요.</span>
            <button
              type="button"
              onClick={applyAnchor}
              disabled={anchorIdx === null}
              data-testid="anchor-apply"
              className={`text-[12px] px-3 py-1.5 rounded-full border font-semibold disabled:opacity-40 ${lightBg ? "border-amber-700/60 bg-amber-500/15 text-amber-800" : "border-amber-400/70 bg-amber-400/20 text-amber-500"}`}
            >
              현재 부분이 싱크 시작
            </button>
            <span className={`text-[12px] ${tones.muted}`} data-testid="anchor-current">
              현재 보정 {auto.applied ? formatOffsetSec(auto.warp.offset) : formatOffsetSec(lyricOffset.offset)}
            </span>
          </div>
        )}
        {anchorMsg && !anchorMode && (
          <span role="status" className={`text-[12px] ${tones.muted}`} data-testid="anchor-msg">{anchorMsg}</span>
        )}

      </div>

      <div className={`stage-grid ${!song.youtubeVideoId && !(song.chords && showChords) ? "no-media" : ""}`}>
        <div className="stage-rail">
          {song.youtubeVideoId && <div className="stage-media">
          {playbackError ? (
            <div
              className={`aspect-video w-full max-w-2xl mx-auto rounded-lg mb-6 border flex flex-col items-center justify-center text-center px-6 gap-3 ${tones.panelBg} ${tones.panelBorder}`}
            >
              <p className={`text-[13px] ${tones.muted}`}>
                {rehearsal ? "이 MR은 여기서 재생할 수 없어요." : "이 영상은 여기서 재생할 수 없어요. 새 탭으로 안 열렸다면 아래를 눌러주세요."}
              </p>
              <a
                href={`https://www.youtube.com/watch?v=${song.youtubeVideoId}`}
                target="_blank"
                rel="noopener noreferrer"
                className="text-[13px] px-3 py-1.5 rounded-full bg-amber-500 text-black font-medium"
              >
                YouTube에서 열기
              </a>
            </div>
          ) : (
            // slot: 원래 자리를 계속 차지해서(레이아웃이 튀지 않게) 가시성 판단 기준이 된다.
            <div ref={setSlotEl} className="aspect-video w-full max-w-2xl mx-auto mb-6" data-testid="player-slot">
              <div
                data-testid="player-frame"
                data-floating={floating ? "true" : "false"}
                className={
                  floating
                    ? "songmode-player-frame fixed z-50 overflow-hidden rounded-lg bg-black shadow-2xl ring-1 ring-white/20"
                    : "songmode-player-frame w-full h-full rounded-lg overflow-hidden"
                }
                style={floating ? { left: float.layout.x, top: float.layout.y, width: float.layout.w } : undefined}
              >
                {floating && (
                  <div className="flex items-center bg-black/85 text-white/80 select-none" style={{ height: FLOAT_HEADER_H }}>
                    {/* 드래그 핸들: iframe이 아니라 이 막대만 끌 수 있다 (포인터 캡처 + touch-action:none → 드래그 중 스크롤/텍스트 선택 없음) */}
                    <div
                      role="button"
                      tabIndex={0}
                      data-testid="float-drag-handle"
                      aria-label="플레이어 이동 (방향키로도 이동할 수 있어요)"
                      title="끌어서 이동"
                      className="flex-1 min-w-0 h-full flex items-center justify-center cursor-grab active:cursor-grabbing touch-none focus-visible:outline focus-visible:outline-2 focus-visible:outline-amber-400"
                      {...float.dragHandlers}
                    >
                      <GripHorizontal className="h-4 w-4" />
                    </div>
                    <button
                      type="button"
                      onClick={() => slotEl?.scrollIntoView({ behavior: "smooth", block: "center" })}
                      className="h-full px-2 flex items-center gap-1 text-[11.5px] hover:text-white"
                      aria-label="영상 원래 위치로 이동"
                      title="원래 위치로"
                    >
                      <ArrowUp className="h-3.5 w-3.5" />
                      {float.layout.w >= 280 && "원래 위치로"}
                    </button>
                    <button
                      type="button"
                      data-testid="float-reset"
                      onClick={float.reset}
                      className="h-full px-2 flex items-center hover:text-white"
                      aria-label="플레이어 위치와 크기 초기화"
                      title="위치·크기 초기화"
                    >
                      <RotateCcw className="h-3.5 w-3.5" />
                    </button>
                  </div>
                )}
                {/* IFrame Player API가 안쪽 div를 실제 iframe으로 교체한다 (재생시간/종료/오류 추적용).
                    React가 관리하는 wrapper로 한 겹 감싸서, 위 헤더가 생기고 사라질 때 YT가 바꿔치기한 노드를 기준으로 삽입하지 않게 한다. */}
                <div key={playerContainerId} className={floating ? "w-full" : "w-full h-full"} style={floating ? { height: videoHeight(float.layout.w) } : undefined}>
                  <div id={playerContainerId} className="w-full h-full" />
                </div>
                {floating && (
                  <div className="flex justify-end bg-black/85" style={{ height: FLOAT_FOOTER_H }}>
                    {/* 우하단 크기 조절 핸들 (영상 위가 아니라 별도 막대라 YouTube 컨트롤을 가리지 않는다) */}
                    <div
                      data-testid="float-resize-handle"
                      aria-hidden="true"
                      title="끌어서 크기 조절"
                      className="h-full w-6 cursor-nwse-resize touch-none flex items-end justify-end p-0.5"
                      {...float.resizeHandlers}
                    >
                      <span className="block h-2.5 w-2.5 border-r-2 border-b-2 border-white/60" />
                    </div>
                  </div>
                )}
              </div>
            </div>
          )}
            {!playbackError && <Transport player={player} />}
          </div>}
        {song.chords && showChords && (
          <pre
            className={`whitespace-pre-wrap break-words font-mono mb-6 leading-relaxed max-w-2xl mx-auto ${CHORDS_SCALE_CLASS[chordsIndex]}`}
            style={{ color: preferences.chordsColor }}
          >
            {displayedChords}
          </pre>
        )}

        </div>
        <div className="stage-main">
        {/* 자동 가사 영역은 부모 글자색을 따른다. 밝은 배경에서는 기본(밝은) 글자색이 안 보이므로 어두운 글자색을 준다 */}
        <div className={lightBg ? "text-black/85" : undefined} data-testid="auto-lyrics-wrap">
          <AutoLyricsBar auto={auto} currentTime={currentTime} mrDuration={duration} />
        </div>

          {timer.available && <ExternalLyrics timer={timer} onStart={chapterBook && song ? () => markTrack(chapterBook, song, Date.now(), "external") : undefined}/>}
          <StageLyrics reading={reading} key={song.id} lines={previewLines} index={currentLineIndex} synced={isSynced} translation={translation}
            playingAt={phase === "playing" ? currentTime - offsetSec : null}
            font={`${LYRICS_SCALE_CLASS[lyricsIndex]} ${LYRICS_FONT_FAMILY_CLASS[preferences.fontFamily] ?? ""}`}
            color={hasLowTextContrast(preferences.lyricsColor, preferences.backgroundColor) ? "var(--book-chrome-text)" : preferences.lyricsColor}
            anchor={anchorMode ? { index: anchorIdx, select: setAnchorIdx } : undefined} />
        </div>
      </div>
    </div>
  );
}
