import { inspectionSummary, selectionMessage } from "../utils/prepOverview";
import { BroadcastHeader } from "../components/BroadcastHeader";
import { ReadingManager } from "../components/song/ReadingManager";
import { useReadingRevision } from "../hooks/useSongReading";
import { readingKey, readingDefaults, readSetting, type SongReading } from "../utils/songReading";
import { ChzzkRequests } from "../components/ChzzkRequests";
import { soopConnection } from "../services/soopConnection";
import { soopIntake } from "../utils/chatIntake";
import { BroadcastChapters } from "../components/BroadcastChapters";
import { HistoryPicks } from "../components/HistoryPicks";
import { SetlistBuilder } from "../components/SetlistBuilder";
import { useAuth } from "../hooks/useAuth";
import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { Link, useParams, useSearchParams } from "react-router-dom";
import { ArrowLeft, ArrowRight, Bookmark, ListMusic, Mic, Monitor, Search, Send } from "lucide-react";
import { OverlayView } from "../components/overlay/OverlayView";
import { LyricsReceiverStatus } from "../components/overlay/LyricsReceiverStatus";
import { ConcertRecoveryPanel } from "../components/song/ConcertRecoveryPanel";
import { confirmAsync, notify } from "../components/ui/feedback";
import { useImeSafeInput } from "../hooks/useImeSafeInput";
import { usePreflight, useLyricsDesignStatus } from "../hooks/usePreflight";
import { playlistRepository } from "../services/playlistRepository";
import { IntakeContext, useChatIntake } from "../hooks/useChatIntake";
import type { Playlist } from "../types/playlist";
import type { Song } from "../types/song";
import { PROFILE_NAME_MAX } from "../types/overlay";
import { broadcastPrepPreferencesKey, deleteBroadcastPrepPreset, readBroadcastPrepPreferences, rememberBroadcastPrepRehearsal, removeRehearsalFollowUp, saveBroadcastPrepPreset, type BroadcastPrepPreset, type RecentRehearsal } from "../utils/broadcastPrepPreferences";
import { toLiveSong, type LiveState } from "../utils/liveBroadcast";
import { captionCheck } from "../utils/preflight";
import { preparedLyrics } from "../lyrics/prepareBook";
import { defaultStudioConfig, toStoredConfig, type StudioConfig } from "../utils/overlayStudio";
import { searchSongs } from "../utils/search";

const SAMPLE_LINES = [
  { text: "夜空を見上げて", trans: "밤하늘을 올려다보면", pron: "요조라오 미아게테" },
  { text: "星の声を聴いて", trans: "별의 목소리를 들어", pron: "호시노 코에오 키이테" },
  { text: "風に歌をのせて", trans: "바람에 노래를 실어", pron: "카제니 우타오 노세테" },
];

const panel = "rounded-2xl border border-white/10 bg-[#191626]";
const RESULT_PAGE_SIZE = 6;

function PrepPreview({ song, config, personal }: { song?: Song; config: StudioConfig; personal?: SongReading }) {
  const canvas = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState({ width: 0, height: 0 });
  useEffect(() => {
    const element = canvas.current;
    if (!element) return;
    const update = () => setSize({ width: element.clientWidth, height: element.clientHeight });
    update();
    const observer = new ResizeObserver(update);
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  const prepared = song && preparedLyrics(song);
  const savedLines = prepared?.lines ?? [];
  const lines = savedLines.length ? savedLines : SAMPLE_LINES;
  const [position, setPosition] = useState(0);
  const [split, setSplit] = useState(true);
  const preferences = personal ?? (song ? readingDefaults() : { pron:true, first:true, trans:false });
  const [override, setReading] = useState<boolean>();
  const reading = override ?? (preferences.first && preferences.pron);
  const showPron = override !== undefined || preferences.pron;
  const personalScale = ["text-sm","text-lg","text-xl","text-2xl"][personal?.size ?? 1];
  const index = Math.min(position, lines.length - 1);
  const line = lines[index];
  const gaps = captionCheck(lines, config.overlay);
  const live: LiveState = {
    v: 1, ts: 0, bookId: "preview", mode: "song",
    song: song ? toLiveSong(song) : { id: "sample", title: "별이 내리는 밤", artist: "샘플 곡" },
    lines: lines.map((line) => line.text),
    trans: lines.map((line) => line.trans ?? ""),
    pron: lines.map((line) => line.pron ?? ""),
    lineIndex: index, synced: true, index: 0, total: 1, queue: [],
  };
  const { w, h, padding, borderW, borderColor, radius } = config.box;
  const scale = Math.min(size.width / w, size.height / h);
  const inset = padding + borderW;

  return (
    <>
      <div className="mb-2 flex flex-wrap items-center justify-between gap-2 text-sm">
        <label><input type="checkbox" checked={split} onChange={e => setSplit(e.target.checked)} /> 내 화면 함께 보기</label>
        {split && <label><input type="checkbox" checked={reading} onChange={e => setReading(e.target.checked)} /> 내 화면 발음 우선</label>}
      </div>
      <div className={split ? "grid gap-3 sm:grid-cols-2" : ""}>
        {split && <div className="min-w-0">
          <p className="mb-1 text-xs text-[#e2c7ff]">내 화면 예시</p>
          <div className="flex aspect-video flex-col justify-center gap-2 rounded-xl bg-[#100d19] p-3 text-center [overflow-wrap:anywhere]">
            <strong className={personalScale+" text-white"}>{reading && line.pron?.trim() ? line.pron : line.text}</strong>
            {showPron && line.pron?.trim() && <span className="text-sm text-[#decff3]">{reading ? line.text : line.pron}</span>}
            {preferences.trans && line.trans && <span className="text-sm text-[#c9bbdf]">{line.trans}</span>}
            {lines[index + 1] && <span className="text-xs text-[#b7accb]">다음 · {(reading && lines[index+1].pron?.trim()) || lines[index+1].text}</span>}
          </div>
        </div>}
        <div className="min-w-0">
        <p className="mb-1 text-xs text-[#e2c7ff]">시청자 화면 예시</p>
      <div
        ref={canvas}
        className="relative isolate grid aspect-video w-full place-items-center overflow-hidden rounded-xl bg-[#21162c] bg-cover bg-center"
        style={{ backgroundImage: "linear-gradient(180deg, #130f2040, #130f20b3), url('/karaoke-lobby.webp')" }}
        aria-label={savedLines.length ? "선택한 곡의 가사 오버레이 미리보기" : "샘플 가사 오버레이 미리보기"}
      >
        {scale > 0 && (
          <div className="relative" style={{ width: w * scale, height: h * scale }}>
            <div className="absolute left-0 top-0 overflow-hidden" style={{
              width: w, height: h, padding, borderRadius: radius, transform: `scale(${scale})`,
              transformOrigin: "top left", border: borderW ? `${borderW}px solid ${borderColor}` : undefined,
            }}>
              <div className="relative h-full w-full">
                <OverlayView finish={config.box.finish} state={live} status="waiting" settings={{ ...config.overlay, animation: false }}
                  width={Math.max(1, w - 2 * inset)} height={Math.max(1, h - 2 * inset)} />
              </div>
            </div>
          </div>
        )}
      </div>
        </div>
      </div>
      <div className="mt-3 flex items-center gap-2 text-sm">
        <button type="button" className="min-h-10 px-1 disabled:opacity-40" disabled={!index} onClick={() => setPosition(index-1)}>이전</button>
        <input className="min-w-0 flex-1 accent-purple-400" type="range" aria-label="미리보기 가사 줄" min={1} max={lines.length} value={index+1} onChange={e => setPosition(+e.target.value-1)} />
        <span className="tabular-nums">{index+1}/{lines.length}</span>
        <button type="button" className="min-h-10 px-1 disabled:opacity-40" disabled={index === lines.length-1} onClick={() => setPosition(index+1)}>다음</button>
      </div>
      {savedLines.length > 0 && <div className="flex flex-wrap gap-2 text-xs">
        {[gaps.blank, gaps.partial].map((list, i) => list.length > 0 && <button type="button" key={i}
          className="rounded-lg border border-amber-300/40 bg-amber-200/10 px-3 py-2 text-amber-100"
          onClick={() => setPosition(list.find(n => n > index) ?? list[0])}>
          {i ? "일부 자막 없음" : "자막 공백"} {list.length}줄 · {list.includes(index) ? "현재 줄 포함" : "위치 보기"} ↗
        </button>)}
      </div>}
      <p className="mt-2 text-xs leading-relaxed text-[#b7accb]">
        {prepared?.local ? "이 브라우저에서 찾은 가사" : savedLines.length ? "곡에 저장된 가사" : "샘플 가사"} 기준이에요. 미리보기 조작은 저장하거나 송출하지 않아요.
      </p>
    </>
  );
}

interface Props {
  songs: Song[];
  loading: boolean;
  error: string | null;
}

export function BroadcastPrepPage({ songs, loading, error }: Props) {
  const { ownerId = "" } = useParams();
  const { profile } = useAuth();
  const ownsBook = profile?.id === ownerId;
  const book = `/books/${encodeURIComponent(ownerId)}`;
  const [params, setParams] = useSearchParams();
  const songId = params.get("song");
  const playlistId = params.get("playlist");
  const [mode, setMode] = useState<"song" | "playlist">(playlistId ? "playlist" : "song");
  const [showPicks, setShowPicks] = useState(false);
  const [showSetlist, setShowSetlist] = useState(false);
  const [query, setQuery] = useState("");
  const [resultLimit, setResultLimit] = useState(RESULT_PAGE_SIZE);
  const search = useImeSafeInput(query, (value) => {
    setQuery(value);
    setResultLimit(RESULT_PAGE_SIZE);
  });
  const [playlists, setPlaylists] = useState<Playlist[] | null>(null);
  const [playlistsFailed, setPlaylistsFailed] = useState(false);
  const [entries, setEntries] = useState<{ id: string; songIds: string[] | null } | null>(null);
  const accepting = useChatIntake(ownsBook ? ownerId : undefined);
  const design = useLyricsDesignStatus(ownerId);
  const overlay = design?.config;
  const [preferences, setPreferences] = useState(() => readBroadcastPrepPreferences(ownerId));
  const [presetId, setPresetId] = useState("");
  const [presetName, setPresetName] = useState("");
  const songPickerTitle = useRef<HTMLHeadingElement>(null);
  const activePreset = preferences.presets.find((item) => item.id === presetId);
  const bookSongs = useMemo(() => songs.filter((song) => song.ownerId === ownerId), [ownerId, songs]);
  const songsById = useMemo(() => new Map(bookSongs.map((song) => [song.id, song])), [bookSongs]);
  const currentPlaylist = playlists?.find((playlist) => playlist.id === playlistId);
  const currentPlaylistId = currentPlaylist?.id;

  useEffect(() => {
    let current = true;
    void playlistRepository.listByOwner(ownerId).then(
      (list) => { if (current) setPlaylists(list); },
      () => { if (current) setPlaylistsFailed(true); },
    );
    return () => { current = false; };
  }, [ownerId]);

  useEffect(() => {
    const syncPreferences = (event: StorageEvent) => {
      if (event.key === broadcastPrepPreferencesKey(ownerId) || event.key === null) {
        setPreferences(readBroadcastPrepPreferences(ownerId));
      }
    };
    window.addEventListener("storage", syncPreferences);
    return () => window.removeEventListener("storage", syncPreferences);
  }, [ownerId]);

  useEffect(() => {
    if (!currentPlaylistId) return;
    let current = true;
    void playlistRepository.listSongEntries(currentPlaylistId).then(
      (items) => { if (current) setEntries({ id: currentPlaylistId, songIds: items.map((item) => item.songId) }); },
      () => { if (current) setEntries({ id: currentPlaylistId, songIds: null }); },
    );
    return () => { current = false; };
  }, [currentPlaylistId]);

  const selected = songId ? songsById.get(songId) : undefined;
  const playlistEntries = entries && entries.id === currentPlaylistId ? entries.songIds : undefined;
  const selectedSongs = mode === "song" ? (selected ? [selected] : []) : (playlistEntries ?? []).flatMap((id) => {
    const song = songsById.get(id);
    return song ? [song] : [];
  });
  const { inspect, toggle } = usePreflight(activePreset?.config ?? overlay);
  const checks = selectedSongs.map(inspect);
  const [previewId, setPreviewId] = useState("");
  const compared = selectedSongs.find(s => s.id === previewId) ?? selectedSongs[0];
  const details = checks.filter(c => c.issues.length || c.external || c.captions?.partial.length);
  const needsReview = checks.filter((entry) => entry.issues.length > 0);
  const previewSong = selectedSongs[0];
  const emptyBook = !loading && !error && !bookSongs.length;
  const selectionNotice = selectionMessage({
    loading, error, emptyBook, playlist: mode === "playlist", selectedId: mode === "playlist" ? playlistId : songId,
    listsFailed: playlistsFailed, listsLoaded: !!playlists, listFound: !!currentPlaylist,
    entries: playlistEntries, count: selectedSongs.length,
  });
  const canRehearse = !selectionNotice && Boolean(previewSong);
  const songStage = (id: string) => `${book}/songs/${encodeURIComponent(id)}/sing`;
  const stageBase = mode === "playlist" && currentPlaylistId
    ? `${book}/playlists/${encodeURIComponent(currentPlaylistId)}/concert`
    : songStage(previewSong?.id ?? "");
  const start = mode === "playlist" && currentPlaylistId && previewSong
    ? new URLSearchParams({ start: previewSong.id }).toString() : "";
  const rehearsalPath = canRehearse ? stageBase + "?rehearsal=1" + (start ? "&" + start : "") : null;
  const stagePath = canRehearse ? stageBase + (start ? "?" + start : "") : null;
  const revision = useReadingRevision();
  const [onlySaved,setOnlySaved] = useState(false);
  const saved = useMemo(() => {
    const items = new Map<string, SongReading>();
    if (ownsBook) for (const song of bookSongs) {
      const value = readSetting(readingKey(profile?.id, ownerId, song.id));
      if (value) items.set(song.id, value);
    }
    return items;
    // Refresh when another screen updates this browser's settings.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [revision, bookSongs, ownsBook, ownerId, profile?.id]);
  const personal = compared && saved.get(compared.id);
  const matches = useMemo(() => searchSongs(onlySaved ? bookSongs.filter(s=>saved.has(s.id)) : bookSongs, query), [bookSongs, query, onlySaved, saved]);
  const connection = useSyncExternalStore(soopConnection.subscribe, soopConnection.get);
  const soop = connection.book === ownerId ? connection.state : undefined;
  const soopLabel = soop ? soopIntake(accepting, soop) : "이 탭 미연결";
  const results = matches.slice(0, resultLimit);
  const previewConfig = activePreset?.config ?? (overlay && overlay !== "error" ? overlay : defaultStudioConfig("lyrics"));
  const recentChoices = preferences.recent.flatMap((item) => {
    const song = item.kind === "song" ? songsById.get(item.id) : undefined;
    const label = item.kind === "playlist" ? playlists?.find((playlist) => playlist.id === item.id)?.name
      : song && [song.title, song.artist].filter(Boolean).join(" · ");
    return label ? [{ ...item, label }] : [];
  });
  const followUps = !loading && !error ? preferences.followUps.flatMap((item) => {
    const song = songsById.get(item.songId);
    return song ? [{ song, note: item.note }] : [];
  }) : [];
  const currentChoice: RecentRehearsal | null = mode === "playlist" && currentPlaylistId
    ? { kind: "playlist", id: currentPlaylistId }
    : selected ? { kind: "song", id: selected.id } : null;

  function chooseMode(next: "song" | "playlist") {
    if (next === mode) return;
    setMode(next);
    setParams({}, { replace: true });
  }

  function rememberRehearsal(choice: RecentRehearsal | null) {
    if (!choice) return;
    try {
      setPreferences(rememberBroadcastPrepRehearsal(ownerId, choice));
    } catch {
      // History is optional and must not prevent opening the rehearsal.
    }
  }

  function selectRehearsal(item: RecentRehearsal) {
    setMode(item.kind);
    setParams({ [item.kind]: item.id }, { replace: true });
  }

  function resolveFollowUp(songId: string) {
    try {
      setPreferences(removeRehearsalFollowUp(ownerId, songId));
      notify("다시 확인 목록에서 제거했어요.", "success");
    } catch {
      notify("해결 표시를 저장하지 못했어요.", "error");
    }
  }

  function savePreset(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    try {
      const next = saveBroadcastPrepPreset(ownerId, presetName, previewConfig);
      setPreferences(next);
      setPresetName("");
      notify("가사 디자인을 이 브라우저에 저장했어요.", "success");
    } catch (error) {
      notify(error instanceof Error && error.name === "Error" ? error.message : "가사 디자인을 저장하지 못했어요.", "error");
    }
  }

  async function removePreset(preset: BroadcastPrepPreset) {
    const confirmed = await confirmAsync({ title: `“${preset.name}”을 삭제할까요?`, confirmLabel: "설정 삭제", tone: "danger" });
    if (!confirmed) return;
    try {
      setPreferences(deleteBroadcastPrepPreset(ownerId, preset.id));
      setPresetId("");
    } catch {
      notify("설정을 삭제하지 못했어요.", "error");
    }
  }

  return (
    <main className="book-focus mx-auto min-h-screen max-w-6xl px-4 pb-16 pt-6 text-[#f5edf9] sm:px-8">
      <div className="flex flex-wrap items-center gap-3 mb-2">
        <Link to={book} className="inline-flex min-h-9 items-center gap-2 rounded-md text-sm text-[#c5b7d6] hover:text-white">
          <ArrowLeft className="size-4" aria-hidden="true" /> 노래책으로
        </Link>
        <Link to={book + "/requests"} className="ml-auto inline-flex items-center gap-2 min-h-9 text-sm text-[#e2c7ff] hover:underline">
          <ListMusic size={16} /> 신청곡 대기열 <ArrowRight size={14} />
        </Link>
        {!!followUps.length && (
          <a href="#prep-follow-ups" className="inline-flex min-h-10 items-center gap-2 rounded-lg border border-white/15 px-3 text-xs font-medium text-[#e2c7ff] hover:bg-white/5">
            <Bookmark className="size-4" aria-hidden="true" /> 다시 확인할 곡 {followUps.length}곡
          </a>
        )}
      </div>

      <BroadcastHeader title="방송 준비" description="리허설은 송출 없이 진행돼요. 실제 송출은 OBS에서 시작하세요.">
        {emptyBook ? <Link to={book + "/songs/new"}><Mic size={16} /> 첫 곡 추가</Link> :
        <button type="button" onClick={() => {
          songPickerTitle.current?.scrollIntoView({ block: "start" });
          songPickerTitle.current?.focus({ preventScroll: true });
        }}><Mic size={16} /> {canRehearse ? "곡 바꾸기" : "곡 고르기"}</button>}
        {canRehearse && <a href="#prep-checks"><ListMusic size={16} /> 곡 점검 보기</a>}
      </BroadcastHeader>
      {ownsBook && <section id="prep-overview" tabIndex={-1} aria-label="방송 전 점검"
        className="mb-5 grid scroll-mt-4 gap-3 text-sm sm:grid-cols-2 lg:grid-cols-3">
        <div className="flex min-w-0 flex-col rounded-2xl border border-[#ffd584]/30 bg-gradient-to-br from-[#35293a] to-[#201b30] p-4 sm:col-span-2 lg:col-span-1">
          <h2 className="flex items-center gap-2 font-semibold text-[#ffdb8e]"><Mic size={16} /> 오늘의 선곡</h2>
          <div role="status" className="my-3 flex-1">
            {selectionNotice ? <>
              <p className="font-semibold">{selectionNotice}</p>
              <p className="mt-1 text-xs leading-5 text-[#d2c5df]">{emptyBook ? "제목과 가수를 등록하면 한 곡씩 리허설할 수 있어요." : "곡을 고르면 반주와 가사 싱크를 점검해요."}</p>
            </> : <>
              <p className="truncate text-lg font-bold" title={previewSong.title}>{previewSong.title}</p>
              <p className="truncate text-xs text-[#d2c5df]">{[mode === "playlist" && `첫 곡 · 총 ${checks.length}곡`, previewSong.artist].filter(Boolean).join(" · ")}</p>
              <a href="#prep-checks" className={`mt-2 inline-block underline underline-offset-4 ${needsReview.length ? "text-[#ffcf98]" : "text-emerald-200"}`}>
                {inspectionSummary(checks)}
              </a>
            </>}
          </div>
          {!canRehearse && !loading && !error && !emptyBook && recentChoices.length > 0 && (
            <button type="button" className="min-h-10 truncate rounded-xl bg-white/5 px-3 text-left text-[#ecdfff] hover:bg-white/10"
              onClick={() => selectRehearsal(recentChoices[0])}>최근 선곡 불러오기 · {recentChoices[0].label}</button>
          )}
          {rehearsalPath && stagePath && previewSong && <div className="flex flex-wrap gap-2 [&_.chapter-launch]:mb-0 [&_.chapter-launch]:min-h-11 [&_.chapter-launch]:rounded-xl [&_.chapter-launch]:border-white/20">
            <Link to={rehearsalPath} onClick={() => rememberRehearsal(currentChoice)}
              className="inline-flex min-h-11 items-center gap-1 rounded-xl bg-[#ffcf66] px-3 font-semibold text-[#251b10] hover:bg-[#ffe09c]">리허설 시작 <ArrowRight size={15}/></Link>
            <BroadcastChapters key={ownerId} book={ownerId} songs={bookSongs} stage={{ path: stagePath, title: previewSong.title }}/>
          </div>}
        </div>

        <div className={panel+" flex min-w-0 flex-col p-4"}>
          <h2 className="flex items-center gap-2 font-semibold"><Send size={16} className="text-[#dcbdff]"/> 신청곡 접수</h2>
          <div className="my-3 flex-1 space-y-2 text-[#e0d6ec]" aria-live="polite">
            <div className="flex justify-between gap-2"><span>전체 접수</span>
              <strong className={accepting ? "text-emerald-200" : accepting === null ? "text-orange-200" : ""}>
                {accepting === undefined ? "확인 중" : accepting === null ? "조회 실패" : accepting ? "켜짐" : "꺼짐"}
              </strong>
            </div>
            <IntakeContext.Provider value={{ book: ownerId, accepting }}>
              <ChzzkRequests key={ownerId} compact summaryOnly bookId={ownerId}/>
            </IntakeContext.Provider>
            <div className="flex justify-between gap-2"><span>SOOP</span><span>{soopLabel}</span></div>
          </div>
          <Link to={book+"/requests?panel=settings"} className="flex min-h-10 items-center justify-between rounded-xl bg-white/5 px-3 font-medium text-[#ecdfff] hover:bg-white/10">접수 설정 <ArrowRight size={15}/></Link>
        </div>

        <div className={panel+" flex min-w-0 flex-col p-4"}>
          <h2 className="flex items-center gap-2 font-semibold"><Monitor size={16} className="text-[#dcbdff]"/> OBS 가사</h2>
          <div className="my-3 flex-1">
            <LyricsReceiverStatus compact key={ownerId} bookId={ownerId} />
            <p role="status" className={design?.pending || overlay === "error" ? "text-orange-200" : "text-[#e0d6ec]"}>
              {design?.pending ? "이 브라우저에만 저장된 편집본이 있어요." : overlay === "error" ? "가사 디자인 조회 실패" : overlay === undefined ? "디자인 확인 중" : overlay ? "저장된 가사 디자인" : "기본 가사 디자인"}
            </p>
          </div>
          <Link to={book + "/overlay-studio?kind=lyrics"} className="flex min-h-10 items-center justify-between rounded-xl bg-white/5 px-3 font-medium text-[#ecdfff] hover:bg-white/10">
            {design?.pending ? "OBS 스튜디오에서 다시 저장하기" : "OBS 스튜디오"} <ArrowRight size={15}/>
          </Link>
        </div>
      </section>}
      {ownsBook && <ConcertRecoveryPanel key={ownerId} bookId={ownerId} songs={bookSongs} playlists={playlists} />}

      <div className="grid grid-cols-1 items-start gap-5 lg:grid-cols-[minmax(0,1.65fr)_minmax(0,1fr)]">
        <section className={`${panel} p-4 sm:p-5`} aria-labelledby="prep-preview">
          <div className="mb-3 flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
            <h2 id="prep-preview" className="text-lg font-semibold">두 화면 리허설</h2>
            <span className="min-w-0 max-w-full text-xs text-[#cebfe0] [overflow-wrap:anywhere]">
              {activePreset ? `미리보기 · ${activePreset.name}` : overlay === undefined ? "설정 확인 중" : overlay === "error" ? "조회 실패 · 기본 디자인" : design?.pending ? (overlay ? "서버 설정 · 편집본 미반영" : "기본 디자인 · 편집본 미반영") : overlay ? "저장된 설정" : "기본 디자인"}
            </span>
          </div>

          {selectedSongs.length > 1 && <select aria-label="미리 볼 곡" className="my-2 w-full rounded-lg bg-[#2a2337] p-2" value={compared?.id} onChange={e => setPreviewId(e.target.value)}>
            {selectedSongs.map(song => <option value={song.id} key={song.id}>{song.title} · {song.artist}</option>)}
          </select>}
          <PrepPreview key={JSON.stringify([compared?.id,personal])} personal={personal} song={compared} config={previewConfig} />
          <details className="mt-4 border-t border-white/10 pt-1">
            <summary className="min-h-11 cursor-pointer rounded-md py-3 text-sm font-semibold">저장한 가사 디자인</summary>
            <p className="mb-3 text-xs leading-relaxed text-[#c5b7d6]">이 브라우저에 디자인을 저장하고, OBS Studio에서 확인한 뒤 적용할 수 있어요.</p>
            {preferences.presets.length > 0 && (
              <div className="mb-3 flex flex-wrap items-center gap-2">
                <select aria-label="저장한 가사 디자인" value={activePreset?.id ?? ""} onChange={(event) => setPresetId(event.target.value)}
                  className="min-h-11 min-w-0 flex-1 rounded-lg border border-white/15 bg-[#13101d] px-3 text-sm">
                  <option value="">현재 OBS 디자인</option>
                  {preferences.presets.map((preset) => <option key={preset.id} value={preset.id}>{preset.name}</option>)}
                </select>
                {activePreset && (
                  <>
                    <Link to={`${book}/overlay-studio`} state={{ broadcastPrepPreset: { ownerId, name: activePreset.name, config: toStoredConfig(activePreset.config) } }}
                      className="inline-flex min-h-11 items-center rounded-lg border border-white/15 px-3 text-sm hover:bg-white/5">
                      Studio에서 열기
                    </Link>
                    <button type="button" className="min-h-11 rounded-lg px-2 text-sm text-[#f7bfae] hover:bg-white/5" onClick={() => void removePreset(activePreset)}>삭제</button>
                  </>
                )}
              </div>
            )}
            <form onSubmit={savePreset} className="flex flex-wrap gap-2">
              <input aria-label="저장할 디자인 이름" value={presetName} onChange={(event) => setPresetName(event.target.value)} maxLength={PROFILE_NAME_MAX}
                placeholder="예: 주말 노래 방송" className="min-h-11 min-w-0 flex-1 rounded-lg border border-white/15 bg-[#13101d] px-3 text-sm placeholder:text-[#b7accb]" />
              <button type="submit" disabled={!presetName.trim() || (!activePreset && overlay === undefined)}
                className="min-h-11 rounded-lg border border-white/15 px-3 text-sm hover:bg-white/5 disabled:opacity-50">
                현재 미리보기 저장
              </button>
            </form>
          </details>
        </section>

        <section className={`${panel} p-4 sm:p-5`} aria-labelledby="prep-songs">
          <h2 ref={songPickerTitle} id="prep-songs" tabIndex={-1} className="scroll-mt-6 mb-3 text-lg font-semibold">오늘 부를 곡</h2>
          {!loading && !error && !!recentChoices.length && (
            <div className="mb-3">
              <h3 className="text-xs font-medium text-[#c5b7d6]">최근 사용 · 선택해서 점검</h3>
              <div className="mt-1 flex flex-wrap gap-1.5">
                {recentChoices.map((item) => (
                  <button key={`${item.kind}-${item.id}`} type="button" className="max-w-full min-h-9 truncate rounded-lg border border-white/10 px-2 text-xs hover:bg-white/5"
                    onClick={() => {
                      selectRehearsal(item);
                      setQuery("");
                      setResultLimit(RESULT_PAGE_SIZE);
                      setOnlySaved(false);
                    }}>
                    {item.kind === "playlist" ? "목록 · " : "곡 · "}{item.label}
                  </button>
                ))}
              </div>
            </div>
          )}
          <div className="grid grid-cols-2 gap-2" role="group" aria-label="리허설 방식">
            {([{ id: "song", text: "한 곡으로 리허설", Icon: Mic }, { id: "playlist", text: "플레이리스트", Icon: ListMusic }] as const).map(({ id, text, Icon }) => (
              <button key={id} type="button" aria-pressed={mode === id} onClick={() => chooseMode(id)}
                className="inline-flex min-h-11 items-center justify-center gap-1.5 whitespace-nowrap rounded-xl border border-white/10 px-1 text-xs font-medium text-[#ddd0eb] sm:px-2 aria-pressed:border-[#c19bec] aria-pressed:bg-[#38264d] aria-pressed:text-white">
                <Icon className="size-4 shrink-0" aria-hidden="true" /> {text}
              </button>
            ))}
          </div>
          {ownsBook && !loading && !error && bookSongs.length > 0 && <>
            <button type="button" aria-expanded={showSetlist} onClick={() => setShowSetlist(!showSetlist)}
              className="mt-3 w-full rounded-xl border border-violet-300/25 bg-violet-400/10 px-3 py-3 text-sm font-semibold text-violet-100 hover:bg-violet-400/20">
              {showSetlist ? "선곡표 접기" : "목 상태에 맞춰 선곡표 짜기"}
            </button>
            {showSetlist && <SetlistBuilder key={ownerId} bookId={ownerId} songs={bookSongs} onSaved={(playlist) => {
              setPlaylists((list) => [...(list ?? []), playlist]);
              setPlaylistsFailed(false);
              selectRehearsal({ kind: "playlist", id: playlist.id });
              setShowSetlist(false);
              songPickerTitle.current?.focus();
            }} />}
          </>}
          {mode === "song" ? (
            <>
              {ownsBook && !loading && !error && bookSongs.length > 0 && <>
                <button type="button" aria-expanded={showPicks} onClick={() => setShowPicks(!showPicks)}
                  className="mt-3 w-full rounded-xl border border-violet-300/25 bg-violet-400/10 px-3 py-3 text-sm font-semibold text-violet-100 hover:bg-violet-400/20">
                  {showPicks ? "추천 접기" : "오늘 뭐 부르지? · 추천 3곡 보기"}
                </button>
                {showPicks && <HistoryPicks key={ownerId} bookId={ownerId} songs={bookSongs} inspect={inspect} preview={!!activePreset} choose={id => {
                  selectRehearsal({ kind: "song", id });
                  setQuery("");
                  setShowPicks(false);
                  songPickerTitle.current?.focus();
                }} />}
              </>}
              {ownsBook && <label className="mt-2 flex min-h-10 items-center gap-2 text-sm">
                <input type="checkbox" checked={onlySaved} onChange={e=>setOnlySaved(e.target.checked)}/> 개인 설정이 있는 곡만 보기 · {saved.size}곡
              </label>}
              <label className="relative mt-3 block">
                <Search className="pointer-events-none absolute left-3 top-3.5 size-4 text-[#c5b7d6]" aria-hidden="true" />
                <input type="search" aria-label="곡 제목이나 가수 검색" value={search.value} {...search.inputProps}
                  className="min-h-11 w-full rounded-xl border border-white/15 bg-[#13101d] pl-9 pr-3 text-sm placeholder:text-[#b7accb]"
                  placeholder="곡 제목이나 가수 검색" />
              </label>
              {!loading && !error && (
                <>
                  <p className="mt-2 text-xs leading-5 text-[#c5b7d6]">제목을 누르면 미리보기, 리허설을 누르면 송출 없이 연습해요.</p>
                  <ul className="mt-2 max-h-52 space-y-1 overflow-y-auto">
                    {results.map((song) => (
                      <li key={song.id} className="flex items-center gap-1.5">
                        <button type="button" aria-pressed={songId === song.id} onClick={() => setParams({ song: song.id }, { replace: true })}
                          className="flex min-h-11 min-w-0 flex-1 flex-col justify-center rounded-lg px-2.5 py-1 text-left text-sm hover:bg-white/5 aria-pressed:bg-[#38264d]">
                          <span className="truncate">{saved.has(song.id) && <span className="mr-2 text-xs text-[#a5f5de]">저장됨</span>}{song.title}</span>
                          <span className="truncate text-xs text-[#c5b7d6]">{song.artist}</span>
                        </button>
                        <Link to={songStage(song.id) + "?rehearsal=1"}
                          aria-label={`${song.title} ${song.artist || ""} 리허설`}
                          onClick={() => rememberRehearsal({ kind: "song", id: song.id })}
                          className="inline-flex min-h-11 shrink-0 items-center gap-1 rounded-lg bg-violet-400/10 px-2.5 text-xs font-semibold text-violet-100 hover:bg-violet-400/25">
                          <Mic className="size-3.5" aria-hidden="true" /> 리허설
                        </Link>
                      </li>
                    ))}
                    {!results.length && <li className="px-2 py-3 text-sm text-[#c5b7d6]">{onlySaved && !saved.size ? "노래 부르기에서 이 곡만 기억을 켜 보세요." : query ? "검색 결과가 없어요." : "노래책에 등록된 곡이 없어요."}</li>}
                    {results.length < matches.length && (
                      <li>
                        <button type="button" onClick={() => setResultLimit((limit) => limit + RESULT_PAGE_SIZE)}
                          className="min-h-11 w-full rounded-lg text-sm text-[#ddd0eb] hover:bg-white/5">
                          더 보기 · {matches.length - results.length}곡
                        </button>
                      </li>
                    )}
                  </ul>
                </>
              )}
            </>
          ) : (
            <div className="mt-3 text-sm text-[#c5b7d6]">
              {playlistsFailed ? <p role="status">플레이리스트를 불러오지 못했어요.</p> : !playlists ? <p>플레이리스트를 불러오는 중…</p> : !playlists.length ? (
                <p>저장된 플레이리스트가 없어요. <button type="button" className="min-h-10 underline underline-offset-4" onClick={() => chooseMode("song")}>한 곡 고르기</button></p>
              ) : (
                <label className="block">
                  <span className="sr-only">공연할 플레이리스트</span>
                  <select value={currentPlaylistId ?? ""} onChange={(event) => setParams(event.target.value ? { playlist: event.target.value } : {}, { replace: true })}
                    className="min-h-11 w-full rounded-xl border border-white/15 bg-[#13101d] px-3 text-[#f5edf9]">
                    <option value="">플레이리스트 선택</option>
                    {playlists.map((playlist) => <option key={playlist.id} value={playlist.id}>{playlist.name}</option>)}
                  </select>
                </label>
              )}
              {currentPlaylistId && (playlistEntries === undefined ? <p className="mt-2">곡 순서를 불러오는 중…</p>
                : playlistEntries === null ? <p className="mt-2" role="status">곡 순서를 불러오지 못했어요.</p>
                : !loading && !selectedSongs.length ? <p className="mt-2">이 플레이리스트에 재생할 곡이 없어요.</p> : null)}
            </div>
          )}
          {loading && <p className="mt-3 text-sm text-[#c5b7d6]">노래책을 불러오는 중…</p>}
          {!loading && error && <p role="status" className="mt-3 text-sm text-[#f7bfae]">노래책을 불러오지 못했어요.</p>}
          {canRehearse && previewSong && (
            <p className="mt-4 break-words text-sm text-[#ddd0eb]">
              {mode === "playlist" ? `${selectedSongs.length}곡 · 첫 곡 ` : "선택한 곡 · "}<strong>{previewSong.title}</strong>
              {previewSong.artist && <span className="text-[#c5b7d6]"> · {previewSong.artist}</span>}
            </p>
          )}
          {rehearsalPath && <div className="mt-3 flex flex-wrap gap-2">
            <Link to={rehearsalPath} onClick={() => rememberRehearsal(currentChoice)} className="inline-flex min-h-11 flex-1 items-center justify-center gap-2 rounded-xl bg-[#e2c7ff] px-4 text-sm font-semibold text-[#251536] hover:bg-[#eedcff]">
              리허설 시작 <ArrowRight size={16} />
            </Link>
            <a className="inline-flex min-h-11 items-center rounded-xl border border-white/20 px-3 text-sm" href="#prep-overview">본방 준비로</a>
          </div>}
        </section>

        <section className={`${panel} p-4 sm:p-5`} aria-labelledby="prep-checks">
          <h2 id="prep-checks" tabIndex={-1} className="scroll-mt-4 text-lg font-semibold">곡 점검</h2>
          {!!followUps.length && (
            <section className="mt-3 rounded-xl border border-white/10 px-3.5 py-3" aria-labelledby="prep-follow-ups">
              <h3 id="prep-follow-ups" className="text-sm font-semibold">다시 확인할 곡 {followUps.length}곡</h3>
              <p className="mt-1 text-xs text-[#c5b7d6]">리허설에서 이 브라우저에 표시한 곡이에요.</p>
              <ul className="mt-2 divide-y divide-white/10">
                {followUps.map(({ song, note }) => (
                  <li key={song.id} className="py-2">
                    <div className="flex flex-wrap items-baseline justify-between gap-x-2 gap-y-1">
                      <span className="min-w-0 [overflow-wrap:anywhere] text-sm font-medium">{song.title}</span>
                      <span className="min-w-0 [overflow-wrap:anywhere] text-xs text-[#c5b7d6]">{song.artist}</span>
                    </div>
                    {note && <p className="mt-1 whitespace-pre-wrap text-sm text-[#ddd0eb] [overflow-wrap:anywhere]">{note}</p>}
                    <div className="mt-1 flex flex-wrap gap-2">
                      <button type="button" className="min-h-9 rounded-lg border border-white/15 px-2.5 text-xs font-medium hover:bg-white/5"
                        aria-label={`${song.title} 곡 선택`} onClick={() => {
                          selectRehearsal({ kind: "song", id: song.id });
                          songPickerTitle.current?.focus();
                        }}>곡 선택</button>
                      <button type="button" className="min-h-9 rounded-lg px-2 text-xs text-[#cec2dd] underline underline-offset-4"
                        aria-label={`${song.title} 해결 표시`} onClick={() => resolveFollowUp(song.id)}>해결 표시</button>
                    </div>
                  </li>
                ))}
              </ul>
            </section>
          )}
          {!checks.length ? (
            <p className="mt-2 text-sm text-[#c5b7d6]">곡을 고르면 MR·가사·발음 상태를 확인할 수 있어요.</p>
          ) : (
            <>
              <p className="mt-2 text-sm text-[#c5b7d6]">
                {checks.length}곡 중 {needsReview.length}곡 확인 필요 · 개인 설정 {checks.filter(c => saved.has(c.song.id)).length}곡
              </p>
              <p className="mt-1 text-xs text-[#c5b7d6]">
                {activePreset ? "미리보기 디자인 기준" : overlay && overlay !== "error" ? "저장한 자막 설정 기준" : "저장한 설정 미확인 · 자막 공백은 집계에서 제외"}
                {checks.some(c => !c.mr && c.synced) && " · 외부 반주 확인은 이 화면에서만 유지돼요."}
              </p>
              <ul className="mt-3 divide-y divide-white/10">
                {details.map(({ song, issues, mr, synced, external, captions }) => (
                  <li key={song.id} className="flex flex-wrap items-center gap-2 py-2 text-sm">
                    <Link to={`${book}/songs/${encodeURIComponent(song.id)}`} className="inline-flex min-h-10 min-w-0 items-center gap-1 hover:underline">
                      <span className="truncate">{song.title}</span><ArrowRight className="size-3.5 shrink-0" aria-hidden="true"/>
                    </Link>
                    {issues.length > 0 && <span className="text-xs text-[#ffd4b4]">{issues.join(" · ")}</span>}
                    {!!captions?.partial.length && <span className="text-xs text-[#e2c7ff]">일부 자막 없음 {captions.partial.length}줄</span>}
                    {!mr && synced && <label className="text-xs"><input type="checkbox" checked={external} onChange={() => toggle(song)} /> 외부 반주 준비함</label>}
                  </li>
                ))}
              </ul>
            </>
          )}
        </section>

        <section className={`${panel} divide-y divide-white/10 px-4 sm:px-5`} aria-label="방송 설정">
          {ownsBook && !loading && !error && <ReadingManager key={ownerId} owner={ownerId} songs={bookSongs} saved={saved}/>}
          <Link to={`${book}/overlay-studio?sets=1`} className="flex min-h-14 items-center gap-2.5 rounded-md py-3 text-sm">
            <Bookmark className="size-4 shrink-0 text-[#dcc1ff]" aria-hidden="true" />
            <span className="flex-1">방송 프리셋</span>
            <span className="text-xs text-[#c5b7d6]">세 화면 함께 적용</span>
            <ArrowRight className="size-4" aria-hidden="true" />
          </Link>
          <Link to={`${book}/overlay-studio?kind=lyrics`} className="flex min-h-14 items-center gap-2.5 rounded-md py-3 text-sm">
            <Monitor className="size-4 shrink-0 text-[#dcc1ff]" aria-hidden="true" />
            <span className="flex-1">OBS 가사 설정</span><ArrowRight className="size-4" aria-hidden="true" />
          </Link>
        </section>
      </div>
    </main>
  );
}
