import { useId, useRef } from "react";
import { createPortal } from "react-dom";
import { Link } from "react-router-dom";
import { ArrowUpRight, Captions, Disc3, ListMusic, MonitorPlay, PanelsTopLeft, Radio, X } from "lucide-react";
import "./ObsMenu.css";

const destinations = [
  [Captions, "가사 자막", "원문 · 발음 · 번역", "overlay-studio?kind=lyrics"],
  [Disc3, "현재 곡", "제목 · 가수 · 다음 곡", "overlay-studio?kind=song"],
  [ListMusic, "신청곡 대기열", "순서 · 표시할 곡 수", "overlay-studio?kind=queue"],
  [PanelsTopLeft, "방송 프리셋", "세 화면을 한 번에 꾸미기", "overlay-studio?sets=1"],
  [Radio, "방송 오버레이 · 연결 확인", "기존 주소 설정과 OBS 연결 테스트", "overlay-settings"],
] as const;

export function ObsMenu({ book }: { book: string }) {
  const modal = useRef<HTMLDialogElement>(null);
  const heading = useId();
  return <>
    <button type="button" aria-haspopup="dialog" onClick={() => modal.current?.showModal()}>
      <MonitorPlay size={17} aria-hidden/>OBS 스튜디오
    </button>
    {createPortal(<dialog ref={modal} className="obs-picker" aria-labelledby={heading}>
      <header>
        <h2 id={heading}>OBS 스튜디오</h2>
        <button type="button" aria-label="닫기" onClick={() => modal.current?.close()}><X size={19}/></button>
      </header>
      <p>방송에 띄울 화면을 선택하세요.</p>
      <div>
        {destinations.map(([Icon, title, note, path]) =>
          <Link key={path} to={`/books/${encodeURIComponent(book)}/${path}`}>
            <Icon aria-hidden size={21}/>
            <span>{title}<small>{note}</small></span>
            <ArrowUpRight aria-hidden size={16}/>
          </Link>
        )}
      </div>
    </dialog>, document.body)}
  </>;
}
