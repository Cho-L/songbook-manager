import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { X } from "lucide-react";
import { STUDIO_THEMES, type BookDesign, type StageBackdrop } from "../types/bookDesign";
import { getBookAppearance } from "../utils/bookAppearance";
import { drawRecap, type RecapData } from "../utils/requestRecap";
import { StageMotion } from "./StageMotion";
import "./StageStudio.css";

const sample: RecapData = {
  kind: "performance", period: "오늘의 무대", days: 1, total: 12, unique: 9, done: 4, scope: "예시 데이터",
  top: ["별이 뜨는 시간", "유리 바다", "우리의 밤"].map((title, i) =>
    ({ title, artist: ["하루", "소라", "나래"][i], count: i === 0 ? 3 : i === 1 ? 2 : 1 })),
};

function Card({ theme }: { theme: StageBackdrop }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    if (canvas.current) void drawRecap(canvas.current, sample, theme, false, "하루의 라이브", null)
      .catch(() => setFailed(true));
  }, [theme]);
  return failed ? <p>결산 카드를 불러오지 못했어요.</p> :
    <canvas ref={canvas} aria-label="공연 결산 카드 예시"/>;
}

export function StageStudio({ design, change }: { design: BookDesign; change: (patch: Partial<BookDesign>) => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [selected, select] = useState<(typeof STUDIO_THEMES)[number]>(STUDIO_THEMES[0]);
  const [view, setView] = useState("방송 화면");
  const [motion, setMotion] = useState(false);
  const { look, label } = selected;
  const book = { ...design, ...look };
  const close = () => dialog.current?.close();

  return <>
    <button type="button" className="stage-launch" onClick={() => {
      select(STUDIO_THEMES.find(t => t.look.backdrop === design.backdrop) ?? STUDIO_THEMES[0]);
      setMotion(design.stageMotion);
      dialog.current?.showModal();
    }}>무대 디자인 스튜디오 열기</button>
    {createPortal(<dialog className="stage-lab" ref={dialog} aria-labelledby="stage-heading">
      <header><h2 id="stage-heading">무대 디자인 스튜디오</h2>
        <button aria-label="스튜디오 닫기" onClick={close}><X size={20}/></button></header>
      <div className="stage-swatches">
        {STUDIO_THEMES.map(t => <button key={t.look.backdrop} aria-pressed={selected === t} onClick={() => select(t)}>
          <img alt="" src={`/stage/${t.look.backdrop}.svg`}/>{t.label}
        </button>)}
      </div>
      <div className="stage-tools">
        {["노래책", "방송 화면", "결산 카드"].map(v =>
          <button key={v} aria-pressed={view === v} onClick={() => setView(v)}>{v}</button>)}
        <span>예시 데이터</span>
      </div>
      <div className="stage-scene" style={{ fontFamily: getBookAppearance(book).fontFamily,
        backgroundImage: view === "결산 카드" ? undefined :
          `linear-gradient(#06061459,#060614a8,#060614ef),url(/stage/${look.backdrop}.svg)` }}>
        {view === "결산 카드" ? <Card key={look.backdrop} theme={look.backdrop}/> :
          view === "노래책" ? <>
            {motion && <StageMotion backdrop={look.backdrop}/>}
            <strong>하루의 노래책</strong>
            {sample.top.map(({title,artist}) => <div className="stage-track" key={title}
              style={{ background: look.backgroundColor, color: look.textColor }}>
              {title} · {artist}<b style={{ color: look.accentColor }}>신청하기</b>
            </div>)}
          </> : <>
            <b style={{ color: look.accentColor }}>●　ON AIR　 /　 하루의 라이브</b>
            <div className="stage-verse" style={{ background: look.backgroundColor + "db" }}>
              오늘 밤, 별을 세어 보자
              <b style={{ color: look.accentColor }}>콘야 호시오 카조에요오</b>
              <strong lang="ja">今夜、星を数えよう</strong>
            </div>
            <span>별이 뜨는 시간　·　하루</span>
          </>}
      </div>
      <p>{view === "방송 화면" ? "OBS 방송 프리셋에서 같은 이름을 고르면 자막과 대기열 색상이 맞춰져요. 배경 이미지는 예시예요." :
        view === "결산 카드" ? "결산 카드 만들기에서 같은 이름의 테마를 선택하세요." :
        "저장한 배너가 있으면 노래책 표지에 배너가 먼저 보여요."}</p>
      <footer>
        <label><input type="checkbox" checked={motion} onChange={e => setMotion(e.target.checked)}/> 노래책 배경 움직임</label>
        <button onClick={() => { change({ backdrop: look.backdrop, stageMotion: motion }); close(); }}>배경만 가져오기</button>
        <button className="stage-apply" onClick={() => { change({ ...look, stageMotion: motion }); close(); }}>{label} 테마 가져오기</button>
      </footer>
      <p>가져온 디자인은 노래책에서 저장해야 공개돼요. OBS 설정은 유지돼요.</p>
    </dialog>, document.body)}
  </>;
}
