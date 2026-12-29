import { useNavigate } from "react-router-dom";
import { archiveFinishedShow } from "../utils/broadcastArchive";
import type { Song } from "../types/song";
import { BroadcastArchive } from "./BroadcastArchive";
import { BroadcastReport } from "./BroadcastReport";
import { reportRange } from "../utils/broadcastReport";
import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Archive, ListMusic } from "lucide-react";
import { active, chapterHint, chapterKey, readSheet, saveSheet, type Sheet } from "../utils/broadcastChapters";
import { markTrack } from "../services/markTrack";
import "./BroadcastChapters.css";

type Track = { title:string; artist:string };


function load(book:string) {
  try { return readSheet(book); } catch { return undefined; }
}

export function BroadcastChapters({ book, track, songs, stage }: { book:string; track?:Track; songs:Song[]; stage?: {path:string; title:string} }) {
  const navigate = useNavigate();
  const [external, setExternal] = useState(false);
  const [sheet,setSheet] = useState(()=>load(book));
  const [now,setNow] = useState(Date.now);
  const dialog = useRef<HTMLDialogElement>(null);
  const field = useRef<HTMLTextAreaElement>(null);
  const [vault,setVault] = useState(false);
  const [report,setReport] = useState(false);
  const [message,setMessage] = useState("");
  const running = sheet && active(sheet,now);
  useEffect(()=>{
    function refresh() { setSheet(load(book)); setNow(Date.now()); }
    function storage(e:StorageEvent) { if (!e.key || e.key===chapterKey(book)) refresh(); }
    window.addEventListener("storage",storage);
    window.addEventListener("songbook:chapters",refresh);
    const timer = window.setInterval(()=>setNow(Date.now()),30000);
    return ()=>{
      window.removeEventListener("storage",storage);
      window.removeEventListener("songbook:chapters",refresh);
      clearInterval(timer);
    };
  },[book]);
  function write(next:Sheet|null, archive = false) {
    try {
      if (JSON.stringify(sheet)!==JSON.stringify(readSheet(book))) {
        setSheet(load(book));
        setMessage("다른 창에서 변경됐어요. 다시 확인해 주세요.");
        return;
      }
      saveSheet(book,next);
      setMessage("");
      if (running && next?.closed && reportRange(next)) {
        if (archive) {
          try {
            const result = archiveFinishedShow(book, next, Date.now());
            setMessage({
              saved: "선곡을 보관했어요. 현재 챕터도 그대로 남아 있어요.",
              empty: "보관할 선곡이 없어요.",
              full: "보관함이 가득 찼어요. 현재 기록은 남아 있으니 공간을 비운 뒤 저장하세요.",
              conflict: "보관함이 변경됐어요. 현재 기록을 유지했으니 보관함을 확인하세요.",
            }[result]);
          } catch { setMessage("기록은 종료됐지만 보관하지 못했어요. 현재 챕터에서 다시 저장할 수 있어요."); }
        }
        setReport(true);
        dialog.current?.scrollTo(0,0);
        requestAnimationFrame(() => dialog.current?.querySelector("h2")?.focus({preventScroll:true}));
      }
      return true;
    } catch { setMessage("저장하지 못했어요. 창을 닫기 전에 내용을 복사하세요."); }
  }
  function start() {
    if (write({start:Date.now(), closed:false, tracks:[], lines:["00:00 방송 시작"], externalLyrics:external})) {
      setExternal(false);
      if (stage) navigate(stage.path);
    }
  }
  function finish(archive: boolean) {
    if (sheet && running) write({...sheet,closed:true,end:Math.min(Date.now(),sheet.start+43200000)},archive);
  }
  function openVault() {
    setSheet(load(book));
    setVault(true);
    setReport(false);
    setMessage("");
    if (!dialog.current?.open) dialog.current?.showModal();
    dialog.current?.scrollTo(0,0);
  }
  const heading = vault ? "방송 기록 보관함" : report ? "방송 종료 리포트" : "방송 챕터";
  const lines = sheet?.lines ?? [];
  return <>
    <button type="button" className="chapter-launch" data-live={!!running}
      onClick={()=>{setNow(Date.now()); setSheet(load(book)); setMessage(""); dialog.current?.showModal();}}>
      <ListMusic size={16}/>{running ? "챕터 기록 중" : stage && sheet === null ? "본방 준비 · 기록 시작" : "방송 챕터"}
    </button>
    {!track && !stage && <button type="button" className="chapter-launch ml-2" onClick={openVault}><Archive size={16}/>방송 기록 보관함</button>}
    {createPortal(<dialog className="chapter-window" data-report={report || vault} onClose={()=>{setReport(false);setVault(false);}} ref={dialog} aria-label={heading}
      onKeyDown={e=>e.stopPropagation()}>
      <header><h2 tabIndex={-1}>{heading}</h2><button type="button" onClick={()=>dialog.current?.close()}>닫기</button></header>
      {vault ? <>
        <button type="button" onClick={()=>setVault(false)}>← 방송 챕터</button>
        <BroadcastArchive key={book} book={book} sheet={sheet}/>
      </> : <>
      {message && <div role="status">{message}</div>}
      {!running && (sheet || track) && <button type="button" onClick={openVault}>방송 기록 보관함</button>}
      {report && sheet && !running && reportRange(sheet) ? <>
        <button type="button" onClick={()=>setReport(false)}>← 챕터로 돌아가기</button>
        <BroadcastReport songs={songs} key={sheet.start} sheet={sheet} book={book}/>
      </> : sheet===undefined ? <p>이 브라우저의 기록을 읽을 수 없어요. 저장 권한을 확인하세요.</p> :
      sheet===null ? <>
        {stage && <p><strong>{stage.title}</strong> 곡 화면을 열면 연결된 OBS 오버레이에 표시될 수 있어요. 실제 송출은 OBS에서 시작하세요.</p>}
        <p>누른 시점부터 시간을 재고 MR 첫 재생을 기록해요. 리허설은 제외해요.</p>
        <label className="chapter-option"><input type="checkbox" checked={external} onChange={e=>setExternal(e.target.checked)}/>외부 반주도 ‘가사 시작’으로 선곡 기록</label>
        <button type="button" className="primary" onClick={start}>{stage ? "기록 시작하고 곡 열기" : "지금부터 기록"}</button>
      </> : <>
        <p>{running ? "● 기록 중" : sheet.closed ? "기록 종료" : "기록 시간 만료"} · {new Date(sheet.start).toLocaleString("ko-KR")} 시작</p>
        {!running && (reportRange(sheet) ?
          <button type="button" className="primary" onClick={()=>{setMessage("");setReport(true);dialog.current?.scrollTo(0,0);}}>방송 종료 리포트 보기</button> :
          <p>이 기록은 방송별 집계 정보가 없어요. 새로 시작한 방송부터 리포트를 제공해요.</p>)}
        {running && stage && <p>{stage.title} 화면을 열면 연결된 OBS 오버레이에 표시될 수 있어요.</p>}
        {running && stage && <button type="button" className="primary" onClick={()=>navigate(stage.path)}>기록 유지하고 곡 열기</button>}
        {running ? <>
          {sheet.tracks && <label className="chapter-option"><input type="checkbox" checked={sheet.externalLyrics === true} onChange={e=>write({...sheet,externalLyrics:e.target.checked})}/>외부 반주도 ‘가사 시작’으로 선곡 기록</label>}
          <p>이미 재생 중이거나 같은 곡을 연달아 부르면 ‘지금 곡 추가’를 누르세요.</p>
        </>
          : <p>영상과 다른 시간이나 제목은 아래에서 수정하세요. 변경 내용은 바로 저장돼요.</p>}
        <textarea aria-label="챕터 목록" ref={field} readOnly={!!running} spellCheck={false} value={lines.join("\n")}
          onChange={e=>write({...sheet,closed:true,end:sheet.closed ? sheet.end : sheet.start+43200000,lines:e.target.value.split("\n")})}/>
        <p>{chapterHint(lines)}</p>
        <footer>
          {running && track && <button type="button" onClick={()=>markTrack(book,track)}>지금 곡 추가</button>}
          {running && !!sheet.tracks?.length && <button type="button" className="primary" onClick={()=>finish(true)}>종료하고 선곡 보관</button>}
          {running && <button type="button" onClick={()=>finish(false)}>기록 종료</button>}
          <button type="button" disabled={!lines.join("").trim()} onClick={async()=>{
            try { await navigator.clipboard.writeText(lines.join("\n")); setMessage("챕터 목록을 복사했어요."); }
            catch { field.current?.select(); setMessage("선택된 내용을 직접 복사하세요."); }
          }}>목록 복사</button>
          {!running && <button type="button" onClick={()=>{if (window.confirm("현재 챕터와 리포트를 삭제할까요? 따로 저장한 보관함 기록만 남아요. 삭제한 챕터는 복구할 수 없어요.")) write(null);}}>기록 삭제</button>}
        </footer>
      </>}
      <small>{running || !sheet ? "이 브라우저에서 최대 12시간 기록해요." : "보관함에는 선곡만 남아요. 다음 방송 전 챕터를 복사하고 현재 기록을 삭제하세요."}</small>
      </>}
    </dialog>, document.body)}
  </>;
}
