import type { useSongReading } from "../../hooks/useSongReading";
import { memo, useEffect, useMemo, useRef, useState } from "react";
import { AudioLines, Languages, LocateFixed, Music2, Pause, Play, RotateCcw, RotateCw } from "lucide-react";
import type { useExternalClock } from "../../hooks/useExternalClock";
import type { YouTubePlayerState } from "../../hooks/useYouTubePlayer";
import type { LyricTranslationControl } from "../../hooks/useLyricTranslation";
import type { LyricLine } from "../../utils/lyrics";
import { LinkifiedText } from "./LinkifiedText";
import "./Performance.css";

function clock(sec: number) {
  return Math.floor(sec / 60) + ":" + String(Math.floor(sec % 60)).padStart(2, "0");
}

export function Transport({ player }: { player: YouTubePlayerState }) {
  const { ready, phase, duration, currentTime, skip, togglePlayback } = player;
  const playing = phase === "playing" || phase === "buffering";
  return (
    <div className="transport" role="group" aria-label="MR 재생">
      <div className="transport-status">
        <strong>MR · {!ready ? "준비 중" : phase === "buffering" ? "버퍼링" : phase === "playing" ? "재생 중" : phase === "paused" ? "일시정지" : phase === "ended" ? "재생 완료" : "대기"}</strong>
        {duration > 0 && <span>남은 시간 {clock(Math.max(0, duration-currentTime))}</span>}
      </div>
      <div className="flex items-center justify-between gap-3 text-xs tabular-nums">
        <span>{clock(currentTime)}</span>
        <progress aria-label="MR 재생 위치" max={duration || 1} value={currentTime} />
        <span>{duration ? clock(duration) : "--:--"}</span>
      </div>
      <div className="mt-2 flex items-center justify-center gap-4">
        <button type="button" disabled={!ready || !duration} aria-label="5초 뒤로" onClick={() => skip(-5)}><RotateCcw size={16}/>5초</button>
        <button type="button" disabled={!ready} className="transport-main" onClick={togglePlayback}>
          {playing ? <Pause size={17} fill="currentColor"/> : <Play size={17} fill="currentColor"/>}
          {playing ? "일시정지" : "재생"}
        </button>
        <button type="button" disabled={!ready || !duration} aria-label="5초 앞으로" onClick={() => skip(5)}>5초<RotateCw size={16}/></button>
      </div>
    </div>
  );
}

export function StageArtist({ artist, phase, mode, external }: {
  external: boolean;
  artist: string;
  phase: YouTubePlayerState["phase"];
  mode: string;
}) {
  const status = phase === "playing" ? (external ? "가사 진행 중" : "MR 재생 중") : phase === "paused" ? "일시정지"
    : phase === "buffering" ? "버퍼링" : null;
  return <p className="stage-artist">
    <span className="stage-mode" data-playing={phase === "playing"}>
      <AudioLines aria-hidden size={15}/>{mode}{status && ` · ${status}`}
    </span>
    {artist}
  </p>;
}

interface ReaderProps {
  reading: ReturnType<typeof useSongReading>;
  lines: LyricLine[];
  index: number;
  synced: boolean;
  playingAt: number | null;
  font: string;
  color: string;
  anchor?: { index: number | null; select: (index: number) => void };
  translation?: LyricTranslationControl;
}

export function StageLyrics({ reading, lines, index, synced, playingAt, font, color, anchor, translation }: ReaderProps) {
  const { pron, first, togglePron } = reading;
  // A translation preview must not overwrite the saved song settings when the task finishes.
  const [showDraft, setShowDraft] = useState(true);
  const trans = translation?.pending ? showDraft : reading.trans;
  const toggleTrans = translation?.pending ? () => setShowDraft(!showDraft) : reading.toggleTrans;
  const hasPron = useMemo(() => lines.some(line => line.pron?.trim()), [lines]);
  const hasTranslation = useMemo(() => lines.some(line => line.trans), [lines]);
  const [paused, setPaused] = useState(false);
  const reader = useRef<HTMLDivElement>(null);
  const follow = synced && !paused && !anchor;
  const positions = useMemo(() => {
    let count = 0;
    return lines.map(line => line.text.trim() ? ++count : count);
  }, [lines]);
  const total = positions.at(-1) ?? 0;
  const position = positions[index] ?? 0;
  let next = -1;
  if (synced) {
    for (let i = index + 1; i < lines.length; i++) {
      if (lines[i].text.trim()) { next = i; break; }
    }
  }
  const firstTime = position === 0 && next >= 0 ? lines[next].time : null;
  const remaining = !anchor && firstTime != null && playingAt != null ? firstTime - playingAt : 0;
  const countdown = remaining > 0 && remaining <= 5 ? Math.ceil(remaining) : 0;
  useEffect(() => {
    const box = reader.current;
    if (!follow || !box) return;
    const current = box.querySelector<HTMLElement>('[data-role="current"]');
    const top = current ? current.offsetTop - (box.clientHeight - current.offsetHeight) * .4 : 0;
    if (!current && index >= 0) return;
    box.scrollTo({ top, behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "instant" : "smooth" });
  }, [follow, index, lines, pron, first, trans, font]);
  const pause = () => { if (follow) setPaused(true); };
  return (
    <section className="stage-lyrics" aria-label="노래 가사">
      <div className="stage-lyric-bar">
        <h2><AudioLines size={19}/>가사
          {synced && total > 0 && <span className="stage-line-count" data-counting={countdown > 0}>
            {countdown ? `첫 소절 ${countdown}초 전` : `${position} / ${total}줄`}
          </span>}
        </h2>
        {reading.available && !anchor && (
          <button type="button" aria-pressed={reading.pinned} aria-label="이 곡만 기억"
            title={reading.pinned ? "이 브라우저에 저장 중이에요. 누르면 이 곡의 설정을 지워요." : "지금은 이 곡에만 임시 적용돼요. 누르면 이 브라우저에 기억해요. OBS에는 영향이 없어요."}
            onClick={reading.togglePin}>{reading.pinned ? "이 곡 기억 중" : "이 곡만 기억"}</button>
        )}
        {hasPron && <button type="button" data-testid="pron-toggle" aria-pressed={pron} onClick={togglePron}>발음</button>}
        {hasPron && pron && <button type="button" aria-pressed={first} onClick={reading.toggleFirst}>발음 우선</button>}
        {hasTranslation && <button type="button" aria-pressed={trans} onClick={toggleTrans}>번역</button>}
        {translation && !anchor && (translation.canFill || translation.running) && (
          <button type="button" disabled={translation.running} onClick={() => { setShowDraft(true); void translation.fill(); }}>
            <Languages size={15}/>{translation.running ? "번역하는 중" : "뜻 채우기"}
          </button>
        )}
        {synced && !anchor && (
          <button className="stage-follow" type="button" aria-pressed={follow} onClick={() => setPaused(!paused)}>
            <LocateFixed size={15}/>{follow ? "자동 스크롤" : "현재 줄로"}
          </button>
        )}
        {anchor && <span>시작할 줄 선택</span>}
      </div>
      {translation && (translation.pending || translation.message || (translation.hasAuto && trans)) && (
        <div className="stage-translation">
          <p role="status">{translation.message || "자동으로 번역한 뜻이 있어요."}</p>
          {translation.pending && <>
            <strong>{trans ? "내 화면 미리보기 · 아직 OBS에 반영되지 않았어요" : "번역 표시를 켜고 내용을 확인해 주세요"}</strong>
            <button type="button" disabled={translation.running || !trans} onClick={() => translation.review(true)}>번역 적용 · OBS 포함</button>
            <button type="button" disabled={translation.running} onClick={() => translation.review(false)}>미리보기 취소</button>
          </>}
          {!translation.pending && translation.hasAuto && !translation.running && <button type="button" onClick={translation.clear}>자동 번역 지우기</button>}
        </div>
      )}
      {synced && total > 0 && <progress className="stage-progress" aria-label="가사 진행" value={position} max={total}/>}
      <div ref={reader} className={`stage-reader ${font}`} style={{ color }} tabIndex={0} role="region" aria-label="가사 스크롤"
        onWheel={pause} onTouchMove={pause}
        onPointerDown={(e) => { if (e.target === e.currentTarget && e.nativeEvent.offsetX >= e.currentTarget.clientWidth) pause(); }}
        onKeyDown={(e) => { if (["PageUp","PageDown","ArrowUp","ArrowDown","Home","End"," "].includes(e.key)) pause(); }}>
        {!lines.length && <div className="stage-empty"><Music2/>등록된 가사가 없어요</div>}
        <LyricRows lines={lines} index={index} synced={synced} next={next} anchor={anchor}
          pron={pron} first={first} trans={trans}/>
      </div>
    </section>
  );
}

// Playback ticks update the countdown, but most ticks leave all lyric rows unchanged.
const LyricRows = memo(function LyricRows({ lines, index, synced, next, anchor, pron, first, trans }:
  Pick<ReaderProps, "lines" | "index" | "synced" | "anchor"> &
  { next: number; pron: boolean; first: boolean; trans: boolean }) {
  return lines.map((line,i) => {
    if (!line.text.trim()) return <div key={i} className="h-5" aria-hidden/>;
    const current = synced && index === i;
    const selectable = anchor && line.time !== null;
    return (
      <p key={i} data-testid="lyric-line" data-role={current ? "current" : next === i ? "next" : synced && i < index ? "past" : "other"}
        data-anchor={anchor?.index === i ? "true" : undefined} aria-current={current || undefined}
        role={selectable ? "button" : undefined} tabIndex={selectable ? 0 : undefined}
        onClick={selectable ? () => anchor.select(i) : undefined}
        onKeyDown={selectable ? (e) => {
          if (e.key === "Enter" || e.key === " ") { e.preventDefault(); anchor.select(i); }
        } : undefined}>
        {pron && first && line.pron?.trim() ? <>
          <span data-testid="line-pron">{line.pron}</span>
          <LinkifiedText text={line.text} className="stage-original"/>
        </> : <>
          <LinkifiedText text={line.text}/>
          {pron && line.pron && <span data-testid="line-pron" className="stage-pron">{line.pron}</span>}
        </>}
        {trans && line.trans && <span className="stage-trans">{line.trans}</span>}
      </p>
    );
  });
});

export function ExternalLyrics({ timer, onStart }: { timer: ReturnType<typeof useExternalClock>; onStart?: () => void }) {
  return <section className="external-lyrics" data-running={timer.running} aria-label="외부 반주 가사 타이머">
    <div>
      <strong>외부 반주</strong>
      {timer.active
        ? <span className="tabular-nums">{clock(timer.elapsed)} · {timer.running ? "가사 진행 중" : "일시정지"}</span>
        : <span>다른 앱에서 반주를 틀 때 함께 눌러 주세요.</span>}
    </div>
    <div>
      <button type="button" onClick={() => { if (!timer.active) onStart?.(); timer.change("toggle"); }}>
        {timer.running ? <Pause size={15}/> : <Play size={15}/>}
        {!timer.active ? "가사 시작" : timer.running ? "가사 일시정지" : "가사 계속"}
      </button>
      {timer.active && <>
        <button type="button" onClick={() => timer.change(-1)}>−1초</button>
        <button type="button" onClick={() => timer.change(1)}>+1초</button>
        <button type="button" onClick={() => timer.change("reset")}>초기화</button>
      </>}
    </div>
    {timer.active && <small>가사가 늦으면 +1초, 빠르면 −1초를 눌러요.</small>}
  </section>;
}

export function MrRecovery({ videoId, timed, retry }: { videoId: string; timed: boolean; retry: () => void }) {
  return <section className="mr-recovery" aria-label="MR 복구">
    <strong role="status">MR을 재생할 수 없어요</strong>
    <p>현재 곡은 그대로 유지돼요.{timed && " 외부 반주를 처음부터 틀 때 ‘가사 시작’을 눌러 주세요."}</p>
    <div>
      <button type="button" onClick={retry}>MR 다시 시도</button>
      <a href={`https://www.youtube.com/watch?v=${encodeURIComponent(videoId)}`} target="_blank" rel="noopener noreferrer">YouTube에서 열기</a>
    </div>
  </section>;
}
