import { useEffect, useRef, useState } from "react";
import { Archive, ChevronRight, Search } from "lucide-react";
import { addRecording, archiveKey, archiveSummary, asSheet, broadcastLimit, parseArchive, recording, searchRecordings, type Recording } from "../utils/broadcastArchive";
import type { Sheet } from "../utils/broadcastChapters";
import { BroadcastReport } from "./BroadcastReport";

function read(book:string) {
  try { return parseArchive(localStorage.getItem(archiveKey(book))); }
  catch { return null; }
}
const date = new Intl.DateTimeFormat("ko-KR",{timeZone:"Asia/Seoul",year:"numeric",month:"short",day:"numeric",hour:"2-digit",minute:"2-digit"});

export function BroadcastArchive({book,sheet}:{book:string;sheet?:Sheet|null}) {
  const [list,setList] = useState(()=>read(book));
  const [query,setQuery] = useState("");
  const [selected,select] = useState<number>();
  const [message,setMessage] = useState("");
  const [now] = useState(Date.now);
  const back = useRef<HTMLButtonElement>(null);
  useEffect(()=>{
    if (selected !== undefined && back.current) {
      back.current.focus({preventScroll:true});
      back.current.closest("dialog")?.scrollTo(0,0);
    }
  },[selected]);
  useEffect(()=>{
    function refresh(e:StorageEvent) {
      if (!e.key || e.key===archiveKey(book)) {
        setList(read(book));
        setMessage("다른 창에서 보관함이 바뀌었어요.");
      }
    }
    window.addEventListener("storage",refresh);
    return ()=>window.removeEventListener("storage",refresh);
  },[book]);
  if (!list) return <p role="alert">보관함을 읽을 수 없어요. 브라우저 저장 권한을 확인해 주세요. 기존 기록은 그대로 두었어요.</p>;
  const current = sheet && recording(sheet,now);
  const saved = list.some(r=>r.start===current?.start);
  const detail = list.find(r=>r.start===selected);
  const results = searchRecordings(list,query);
  const {total,unique,top,pick} = archiveSummary(list);
  function update(next:Recording[], notice:string) {
    try {
      const latest = read(book);
      if (!latest || JSON.stringify(latest)!==JSON.stringify(list)) {
        setList(latest);
        setMessage("보관함이 변경됐어요. 다시 확인해 주세요.");
        return;
      }
      if (next.length) localStorage.setItem(archiveKey(book),JSON.stringify(next));
      else localStorage.removeItem(archiveKey(book));
      setList(next);
      setMessage(notice);
      select(undefined);
      setQuery("");
    } catch { setMessage("저장 공간이나 권한을 확인해 주세요. 기존 기록은 유지돼요."); }
  }
  return <div className="broadcast-vault">
    <div role="status">{message}</div>
    {detail ? <>
      <div className="vault-tools">
        <button ref={back} type="button" onClick={()=>{select(undefined);setMessage("");}}>← 보관함 목록</button>
        <button type="button" onClick={()=>{
          if (window.confirm(date.format(detail.start)+" 방송을 보관함에서 삭제할까요? 복구할 수 없어요. 현재 챕터는 유지돼요.")) {
            update(list.filter(r=>r.start!==detail.start),"보관함에서 삭제했어요.");
          }
        }}>보관함에서 삭제</button>
      </div>
      <p>신청 통계는 지금 남아 있는 기록으로 다시 계산해요. 보관 기간이 지나면 달라질 수 있어요.</p>
      <BroadcastReport key={detail.start} sheet={asSheet(detail)} book={book}/>
    </> : <>
      {current && <div className="vault-save">
        <div><b>최근 종료한 방송 · {current.tracks.length}회 선곡</b><br/>{date.format(current.start)}</div>
        {saved ? <strong>✓ 보관 완료</strong> : list.length >= broadcastLimit ?
          <span>보관함이 가득 찼어요. 한 편을 삭제한 뒤 다시 저장하세요.</span> :
          <button className="primary" type="button" onClick={()=>update(addRecording(list,current),"선곡을 보관했어요. 현재 챕터를 삭제해도 보관함에 남아요.")}>이 방송 저장</button>}
      </div>}
      {saved && <p>다음 방송을 시작하려면 방송 챕터로 돌아가 편집한 목록을 복사한 뒤 기록을 삭제하세요. 보관한 선곡은 남아요.</p>}
      <p>이 브라우저에 최대 {broadcastLimit}편의 시간과 곡명·가수만 저장해요. 챕터 편집 내용과 신청자 정보는 제외해요. 사이트 데이터를 지우면 사라져요.</p>
      {top ? <>
        <div className="vault-summary">
          <div><span>보관한 방송 {list.length}편</span><b>{unique}곡 · {total}회 선곡</b></div>
          <div><span>최다 선곡 · {top.count}회</span><b>{top.title} · {top.artist}</b></div>
          {pick && <div><span>다시 불러볼 곡 · 마지막 선곡 {date.format(pick.last)}</span><b>{pick.title} · {pick.artist}</b></div>}
        </div>
        <label className="vault-search"><Search size={18}/><input type="search" aria-label="방송 선곡 검색" placeholder="곡명이나 가수로 방송 찾기" value={query} onChange={e=>setQuery(e.target.value)}/></label>
        {!results.length && <p>일치하는 방송이 없어요.</p>}
        {results.map(r=><button type="button" className="vault-entry" key={r.start} onClick={()=>{select(r.start);setMessage("");}}>
          <span><b>{date.format(r.start)} · {r.tracks.length}회</b><br/>{r.tracks.slice(0,3).map(t=>t.title).join(" / ")}{r.tracks.length>3?" 외":""}</span>
          <ChevronRight aria-hidden size={20}/>
        </button>)}
        <small>한국 시간 기준 · 첫 재생과 직접 추가를 집계해요. 가장 최근 방송에 없었던 곡 중 마지막 선곡 방송이 가장 오래된 곡을 추천해요.</small>
      </> : <div className="vault-empty"><Archive size={28}/><b>아직 보관한 방송이 없어요</b>
        <span>방송 챕터에서 기록을 시작하고 한 곡 이상 남긴 뒤 종료하면 여기서 저장할 수 있어요.</span></div>}
    </>}
  </div>;
}
