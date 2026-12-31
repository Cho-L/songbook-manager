import { encodeTracks, presetTracks, type TrackPreset } from "../utils/lyricTracks";
import { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { ArrowLeft, ArrowRight, ListMusic, RotateCcw, SkipForward } from "lucide-react";
import { OverlayView } from "../components/overlay/OverlayView";
import { QueueOverlayView } from "../components/overlay/QueueOverlayView";
import type { LiveState } from "../utils/liveBroadcast";
import { defaultStudioConfig } from "../utils/overlayStudio";
import { DEFAULT_QUEUE_OVERLAY } from "../utils/queueOverlay";
import type { BroadcastQueue } from "../utils/songRequest";

const SONGS = [
  {
    id: "demo-night", title: "유리빛 밤", artist: "별빛 밴드", requesterName: "별님", hasMr: true,
    lyrics: [
      { text: "窓辺に落ちた星を数えて", pron: "마도베니 오치타 호시오 카조에테", trans: "창가에 떨어진 별을 세며" },
      { text: "夜の向こうへ声を届ける", pron: "요루노 무코오에 코에오 토도케루", trans: "밤 너머로 목소리를 전해" },
      { text: "朝を待つ街がそっと光る", pron: "아사오 마츠 마치가 솟토 히카루", trans: "아침을 기다리는 거리가 살며시 빛나" },
    ],
  },
  {
    id: "demo-wave", title: "달빛 수평선", artist: "은하선", requesterName: "파도님", hasMr: true,
    lyrics: [
      { text: "달빛이 번지는 수평선을 따라", pron: "", trans: "" },
      { text: "작은 목소리 하나를 띄워 보내", pron: "", trans: "" },
    ],
  },
  {
    id: "demo-road", title: "새벽 골목", artist: "별빛 밴드", requesterName: "하늘님", hasMr: false,
    lyrics: [
      { text: "불이 꺼진 골목을 조용히 걸어", pron: "", trans: "" },
      { text: "어제 남겨 둔 멜로디를 불러", pron: "", trans: "" },
    ],
  },
] as const;

/** 자막 글자에는 최소 크기가 있어 좁은 화면에 그대로 그리면 곡 제목을 덮는다. 이 폭으로 그린 뒤 줄여서 실제 방송 비율을 지킨다. */
const MIN_STAGE_WIDTH = 640;
const layouts = [
  ["triple", "세 줄 모두"], ["translated", "번역 + 원문"], ["equal", "원문 + 발음"], ["original", "원문만"],
] as const;
const initialPosition = { song: 0, line: 0 };
const lyricStyle = {
  ...defaultStudioConfig("lyrics").overlay, animation: false,
  lyricsPron: "on", lyricsPronFirst: true, accent: "f5ceff",
} as const;
const queueStyle = { ...DEFAULT_QUEUE_OVERLAY, ac: "#e2c7ff", bg: 0, fs: 18, head: false, sa: false, gap: 5 };
const panel = "rounded-2xl border border-white/10 bg-[#191626]";
const secondary = "inline-flex min-h-11 items-center justify-center gap-2 rounded-xl border border-white/15 px-3 sm:px-4 text-sm font-medium hover:bg-white/10 disabled:opacity-45";
const primary = "inline-flex min-h-11 items-center justify-center gap-2 rounded-xl bg-[#e2c7ff] px-3 sm:px-4 text-sm font-semibold text-[#251536] hover:bg-[#eedcff] disabled:opacity-45";

export function BroadcastDemoPage() {
  const [position, setPosition] = useState(initialPosition);
  const [layout, setLayout] = useState<TrackPreset>("triple");
  const [readingFirst, setReadingFirst] = useState(true);
  const [requested, setRequested] = useState(false);
  const songs = requested ? SONGS : SONGS.slice(0, -1);
  const stage = useRef<HTMLDivElement>(null);
  const [dimensions, setDimensions] = useState({ width: 0, height: 0 });
  useEffect(() => {
    const element = stage.current;
    if (!element) return;
    const update = () => setDimensions({ width: element.clientWidth, height: element.clientHeight });
    update();
    const observer = new ResizeObserver(update);
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  const stageScale = Math.min(1, dimensions.width / MIN_STAGE_WIDTH);
  const current = songs[position.song];
  const lyric = current.lyrics[position.line];
  const next = songs[position.song + 1];
  const live: LiveState = {
    v: 1, ts: 0, bookId: "demo", mode: "concert",
    song: { id: current.id, title: current.title, artist: current.artist },
    lines: current.lyrics.map((line) => line.text),
    trans: current.lyrics.map(line => line.trans),
    pron: current.lyrics.map((line) => line.pron),
    lineIndex: position.line, synced: true, index: position.song, total: songs.length, queue: [],
  };
  const queue: BroadcastQueue = {
    accepting: true, pendingCount: 0,
    queue: songs.slice(position.song).map(({ id, title, artist, requesterName }, index) => ({
      id, songId: id, title, artist, requesterName, status: index === 0 ? "playing" : "approved",
    })),
  };

  return (
    <main className="book-focus mx-auto min-h-screen max-w-6xl px-4 pb-12 pt-5 text-[#f5edf9] sm:px-8">
      <Link to="/" className="mb-4 inline-flex min-h-10 items-center gap-2 rounded-md text-sm text-[#c5b7d6] hover:text-white">
        <ArrowLeft className="size-4" aria-hidden="true" /> 노래책으로
      </Link>
      <header className="mb-6 border-b border-white/10 pb-5">
        <h1 className="font-serif text-4xl tracking-tight sm:text-5xl">샘플 방송 체험</h1>
        <p className="mt-2 text-sm leading-relaxed text-[#c5b7d6]">내가 읽을 발음과 시청자에게 보여줄 자막을 따로 바꿔 보세요. 로그인 없이 채팅 신청도 연습할 수 있어요.</p>
      </header>

      <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1.65fr)_minmax(0,1fr)]">
        <section className={`${panel} min-w-0 p-4 sm:p-5`} aria-labelledby="demo-preview">
          <div className="mb-3 flex flex-wrap items-baseline justify-between gap-2">
            <h2 id="demo-preview" className="text-lg font-semibold">시청자 화면</h2>
            <span className="text-xs text-[#cebfe0]">샘플 · 실제 송출 없음</span>
          </div>
          <div ref={stage} className="relative isolate aspect-video min-h-52 w-full overflow-hidden rounded-xl bg-[#25152b] bg-cover bg-center"
            style={{ backgroundImage: "linear-gradient(135deg, #1b102be0, #220b2950 54%, #150b1cbb), url('/karaoke-lobby.webp')" }}>
            {dimensions.width > 0 && (
              <div className="absolute left-0 top-0 origin-top-left"
                style={{ width: dimensions.width / stageScale, height: dimensions.height / stageScale, transform: `scale(${stageScale})` }}>
                <OverlayView state={live} settings={{ ...lyricStyle, lyricsMode: "current", lyricsTracks: encodeTracks(presetTracks(lyric.pron ? layout : "original")) }} status="waiting" width={dimensions.width / stageScale} height={dimensions.height / stageScale} />
              </div>
            )}
            <div className="pointer-events-none absolute left-4 top-4 max-w-[80%] sm:left-6 sm:top-6">
              <p className="text-xs font-medium text-[#e2c7ff]">현재 곡</p>
              <p className="mt-1 break-words text-xl font-semibold sm:text-3xl" data-testid="demo-song-title">{current.title}</p>
              <p className="mt-0.5 text-sm text-[#eee2f7]">{current.artist}</p>
            </div>
          </div>
          {lyric.pron ? <div className="mt-3 grid grid-cols-2 gap-2 sm:flex sm:flex-wrap" role="group" aria-label="시청자 자막 구성">
            {layouts.map(([id, label]) => <button key={id} type="button" aria-pressed={layout === id}
              className="min-h-10 rounded-full border border-white/15 px-3 text-sm text-[#ded5ee] hover:bg-white/10 aria-pressed:border-[#d9baff] aria-pressed:bg-[#49345e] aria-pressed:text-white"
              onClick={() => setLayout(id)}>{label}</button>)}
          </div> : <p className="mt-3 text-sm text-[#cebfe0]">한국어 곡은 원문을 표시해요. 세 줄 자막은 첫 곡에서 체험해 보세요.</p>}
          <p className="sr-only" role="status">{current.title}. {lyric.pron || lyric.text}</p>
          <div className="mt-4 flex flex-wrap items-center gap-1 sm:gap-2">
            <button type="button" className={secondary} disabled={position.line + 1 >= current.lyrics.length}
              onClick={() => setPosition((previous) => ({ ...previous, line: Math.min(previous.line + 1, songs[previous.song].lyrics.length - 1) }))}>
              다음 가사 <ArrowRight className="size-4" aria-hidden="true" />
            </button>
            <button type="button" className={primary} disabled={!next}
              onClick={() => setPosition((previous) => ({ song: Math.min(previous.song + 1, songs.length - 1), line: 0 }))}>
              다음 곡 <SkipForward className="size-4" aria-hidden="true" />
            </button>
            <button type="button" className="ml-auto inline-flex min-h-11 items-center gap-1 rounded-md px-1 text-xs font-medium text-[#d8c7e9] hover:text-white"
              onClick={() => { setPosition(initialPosition); setLayout("triple"); setReadingFirst(true); setRequested(false); }}>
              <RotateCcw className="size-3.5" aria-hidden="true" /> 처음부터
            </button>
          </div>
        </section>

        <div className="min-w-0 space-y-4">
          <section className="rounded-2xl border border-[#91ecdf]/25 bg-[#14232b] p-4 sm:p-5" aria-label="내 가사 화면">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-lg font-semibold">내 화면</h2>
              {lyric.pron && <label className="flex min-h-10 items-center gap-2 text-sm text-[#b6f1ec]">
                <input type="checkbox" checked={readingFirst} onChange={e => setReadingFirst(e.target.checked)} /> 발음 우선
              </label>}
            </div>
            <p className="mt-3 text-xl font-semibold text-[#b6f1ec]">{(readingFirst && lyric.pron) || lyric.text}</p>
            {lyric.pron && <p className="mt-1 text-sm text-[#d6dde6]">{readingFirst ? lyric.text : lyric.pron}</p>}
            <p className="mt-3 text-xs text-[#a5c1c5]">내 화면을 바꿔도 시청자 자막은 그대로예요.</p>
          </section>
          <section className={`${panel} p-4 sm:p-5`} aria-labelledby="demo-playlist">
            <h2 id="demo-playlist" className="mb-3 flex items-center gap-2 text-lg font-semibold">
              <ListMusic className="size-[18px] text-[#dcc1ff]" aria-hidden="true" /> 샘플 플레이리스트
            </h2>
            <ol className="space-y-1.5">
              {songs.map((song, index) => (
                <li key={song.id}>
                  <button type="button" aria-pressed={position.song === index} onClick={() => setPosition({ song: index, line: 0 })}
                    className="flex min-h-11 w-full items-center gap-3 rounded-lg border border-transparent px-2.5 py-2 text-left hover:bg-white/5 aria-pressed:border-[#916eb6] aria-pressed:bg-[#38264d]">
                    <span className="text-xs tabular-nums text-[#cebfe0]">{index + 1}</span>
                    <span className="min-w-0 flex-1 break-words text-sm font-medium">{song.title}</span>
                    <span className={`shrink-0 text-xs ${song.hasMr ? "text-[#d8c7e9]" : "text-[#ffd4b4]"}`}>{song.hasMr ? "MR 준비" : "MR 없음"}</span>
                  </button>
                </li>
              ))}
            </ol>
          </section>
          <section className={`${panel} p-4 sm:p-5`} aria-labelledby="demo-queue">
            <h2 id="demo-queue" className="mb-2 text-lg font-semibold">샘플 신청곡 대기열</h2>
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2 rounded-xl bg-black/25 px-3 py-2 text-sm">
              <span>!신청 새벽 골목</span>
              {requested ? <span role="status" className="text-[#b6f1ec]">접수 완료 · 3번째 곡</span> :
                <button className={secondary} onClick={() => setRequested(true)} type="button">채팅 신청 체험</button>}
            </div>
            <QueueOverlayView queue={queue} settings={queueStyle} />
          </section>
        </div>
      </div>
      <div className="mt-6 flex justify-end">
        <Link to="/admin/login?mode=signup" className={secondary}>무료로 내 노래책 만들기 <ArrowRight className="size-4" aria-hidden="true" /></Link>
      </div>
    </main>
  );
}
