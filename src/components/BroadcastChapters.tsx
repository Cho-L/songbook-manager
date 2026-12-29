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

export function BroadcastChapters({ book, track, songs }: { book:string; track?:Track; songs:Song[] }) {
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
  function write(next:Sheet|null) {
    try {
      if (JSON.stringify(sheet)!==JSON.stringify(readSheet(book))) {
        setSheet(load(book));
        setMessage("다른 창에서 변경됐어요. 다시 확인해 주세요.");
        return;
      }
      saveSheet(book,next);
      setMessage("");
      if (running && next?.closed && reportRange(next)) {
        setReport(true);
        dialog.current?.scrollTo(0,0);
        requestAnimationFrame(() => dialog.current?.querySelector("h2")?.focus({preventScroll:true}));
      }
    } catch { setMessage("저장하지 못했어요. 창을 닫기 전에 내용을 복사하세요."); }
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
      <ListMusic size={16}/>{running ? "챕터 기록 중" : "방송 챕터"}
    </button>
    {!track && <button type="button" className="chapter-launch ml-2" onClick={openVault}><Archive size={16}/>방송 기록 보관함</button>}
    {createPortal(<dialog className="chapter-window" data-report={report || vault} onClose={()=>{setReport(false);setVault(false);}} ref={dialog} aria-label={heading}
      onKeyDown={e=>e.stopPropagation()}>
      <header><h2 tabIndex={-1}>{heading}</h2><button type="button" onClick={()=>dialog.current?.close()}>닫기</button></header>
      {vault ? <>
        <button type="button" onClick={()=>setVault(false)}>← 방송 챕터</button>
        <BroadcastArchive key={book} book={book} sheet={sheet}/>
      </> : <>
      {!running && <button type="button" onClick={openVault}>{sheet?.tracks?.length ? "보관함에 선곡 저장하기" : "방송 기록 보관함"}</button>}
      {report && sheet && !running && reportRange(sheet) ? <>
        <button type="button" onClick={()=>setReport(false)}>← 챕터로 돌아가기</button>
        <BroadcastReport songs={songs} key={sheet.start} sheet={sheet} book={book}/>
      </> : sheet===undefined ? <p>이 브라우저의 기록을 읽을 수 없어요. 저장 권한을 확인하세요.</p> :
      sheet===null ? <>
        <p>방송이나 녹화를 시작할 때 눌러 주세요. 지금부터 00:00으로 기록해요.</p>
        <p>노래 부르기와 공연 모드에서 MR이 처음 재생될 때 시간과 곡명·가수를 남겨요. 리허설은 제외해요.</p>
        <button type="button" className="primary" onClick={()=>write({start:Date.now(),closed:false,tracks:[],lines:["00:00 방송 시작"]})}>지금부터 기록</button>
      </> : <>
        <p>{running ? "● 기록 중" : sheet.closed ? "기록 종료" : "기록 시간 만료"} · {new Date(sheet.start).toLocaleString("ko-KR")} 시작</p>
        {!running && (reportRange(sheet) ?
          <button type="button" className="primary" onClick={()=>{setMessage("");setReport(true);dialog.current?.scrollTo(0,0);}}>방송 종료 리포트 보기</button> :
          <p>이 기록은 방송별 집계 정보가 없어요. 새로 시작한 방송부터 리포트를 제공해요.</p>)}
        {running ? <p>외부 MR이나 이미 재생 중인 곡은 노래 화면에서 직접 추가하세요. 종료 후 시간을 수정할 수 있어요.</p>
          : <p>영상과 다른 시간이나 제목은 아래에서 수정하세요. 변경 내용은 바로 저장돼요.</p>}
        <textarea aria-label="챕터 목록" ref={field} readOnly={!!running} spellCheck={false} value={lines.join("\n")}
          onChange={e=>write({...sheet,closed:true,end:sheet.closed ? sheet.end : sheet.start+43200000,lines:e.target.value.split("\n")})}/>
        <p>{chapterHint(lines)}</p>
        <footer>
          {running && track && <button type="button" onClick={()=>markTrack(book,track)}>지금 곡 추가</button>}
          {running && <button type="button" onClick={()=>write({...sheet,closed:true,end:Math.min(Date.now(),sheet.start+43200000)})}>기록 종료</button>}
          <button type="button" className="primary" disabled={!lines.join("").trim()} onClick={async()=>{
            try { await navigator.clipboard.writeText(lines.join("\n")); setMessage("챕터 목록을 복사했어요."); }
            catch { field.current?.select(); setMessage("선택된 내용을 직접 복사하세요."); }
          }}>목록 복사</button>
          {!running && <button type="button" onClick={()=>{if (window.confirm("현재 챕터와 리포트를 삭제할까요? 따로 저장한 보관함 기록만 남아요. 삭제한 챕터는 복구할 수 없어요.")) write(null);}}>기록 삭제</button>}
        </footer>
      </>}
      <div role="status">{message}</div>
      <small>이 브라우저에 한 방송을 최대 12시간 기록해요. 챕터에서 지운 곡도 리포트에 남아요. 다음 방송 전에는 선곡을 보관함에 따로 저장하고 현재 기록을 삭제하세요. 편집한 챕터는 먼저 복사하세요.</small>
      </>}
    </dialog>, document.body)}
  </>;
}
