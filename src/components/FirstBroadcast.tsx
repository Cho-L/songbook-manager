import { useImperativeHandle, useMemo, useRef, useState, type Ref } from "react";
import { Link } from "react-router-dom";
import { Check, ChevronDown, Mic2 } from "lucide-react";
import type { Song } from "../types/song";
import { firstBroadcastProgress, firstRehearsal } from "../utils/firstBroadcast";
import "./FirstBroadcast.css";

type View = "open" | "closed" | "hidden";
export type FirstBroadcastHandle = { show: () => void };
type Props = {
  ref: Ref<FirstBroadcastHandle>;
  book: string;
  songs: Song[];
  accepting?: boolean;
  onPaste: () => void;
  onPrepare: () => void;
  preparing: boolean;
};

function read(key: string) {
  try { return localStorage.getItem(key); } catch { return null; }
}
function save(key: string, value: string) {
  try { localStorage.setItem(key, value); } catch { /* 이 탭에서는 계속 사용할 수 있다. */ }
}

export function FirstBroadcast({ref, book, songs, accepting, onPaste, onPrepare, preparing}: Props) {
  const key = "songbook:first-broadcast:" + book;
  const path = "/books/" + encodeURIComponent(book);
  const [view, setView] = useState<View>(() => {
    const value = read(key);
    return value === "open" || value === "hidden" || value === "closed" ? value : songs.length ? "closed" : "open";
  });
  const [obs, setObs] = useState(() => read(key + ":obs") === "yes");
  const toggle = useRef<HTMLButtonElement>(null);
  function change(value: View) {
    setView(value);
    save(key, value);
  }
  useImperativeHandle(ref, () => ({ show() {
    change("open");
    requestAnimationFrame(() => toggle.current?.focus());
  }}));

  // 접었을 때는 가사 캐시를 읽지 않는다. 미리 찾기 창을 닫으면 새 결과를 반영한다.
  const setup = useMemo(() => view === "open" && !preparing ? firstRehearsal(songs) : null, [songs, view, preparing]);
  if (view === "hidden") return null;
  const count = firstBroadcastProgress(songs.length, !!setup?.ready, obs, accepting);
  const target = setup?.target;
  const steps = [
    { name:"노래책 만들기", done:true, note:"방송인 전용 도우미예요." },
    { name:"곡 등록", done:songs.length > 0, note:songs.length ? songs.length + "곡 등록됨" : "제목과 가수 목록을 붙여넣어도 돼요.",
      action:<><Link to={path + "/songs/new"}>한 곡 추가</Link><button onClick={onPaste}>목록 붙여넣기</button></> },
    { name:"MR과 가사 준비", done:!!setup?.ready,
      note:!target ? "곡을 등록하면 점검할 수 있어요." : setup?.ready ? target.title + " · MR 주소와 전체 싱크 있음" : "한 곡에 MR과 전체 싱크 가사를 준비하세요.",
      action:target && <>
        {!target.youtubeVideoId?.trim() && <Link to={path + "/songs/" + encodeURIComponent(target.id) + "/edit#mr"}>MR 찾기</Link>}
        {!setup?.ready && <button onClick={onPrepare}>가사 미리 찾기</button>}
        <Link to={path + "/broadcast-prep?song=" + encodeURIComponent(target.id)}>리허설 준비</Link>
      </> },
    { name:"OBS 화면 확인", done:obs, note:"OBS에 자막이 보이면 직접 체크하세요.",
      action:<><Link to={path + "/overlay-studio?kind=lyrics"}>OBS 가사 설정</Link>
        <label><input type="checkbox" checked={obs} onChange={event => {
          setObs(event.target.checked);
          save(key + ":obs", event.target.checked ? "yes" : "no");
        }}/> 확인했어요</label></> },
    { name:"신청곡 접수", done:accepting === true, note:accepting ? "현재 접수 중이에요." : accepting === false ? "현재 접수가 꺼져 있어요." : "접수 설정에서 상태를 확인하세요.",
      action:<Link to={path + "/requests?panel=settings"}>접수 설정</Link> },
  ];
  return <section className="first-show" aria-label="첫 방송 준비 도우미">
    <button className="first-toggle" ref={toggle} aria-expanded={view === "open"} onClick={() => change(view === "open" ? "closed" : "open")}>
      <Mic2 size={18} aria-hidden/>첫 방송 준비
      {setup && <span>{count}/5 완료</span>}
      <ChevronDown size={17} aria-hidden/>
    </button>
    {view === "open" && <>
      <ol onClickCapture={() => save(key, "open")}>{steps.map(({name, done, note, action}, index) =>
        <li key={name} data-done={done}>
          <b>{done ? <><Check size={16} aria-hidden/><span className="sr-only">완료</span></> : index + 1}</b>
          <div><strong>{name}</strong><p>{note}</p></div>
          {action && <div className="first-actions">{action}</div>}
        </li>)}</ol>
      <footer>숨긴 뒤에는 더보기에서 다시 열 수 있어요.<button onClick={() => change("hidden")}>도우미 숨기기</button></footer>
    </>}
  </section>;
}
