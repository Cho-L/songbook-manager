import { NextShow } from "./NextShow";
import type { Song } from "../types/song";
import { useEffect, useMemo, useState } from "react";
import { getAdminRequestRepository } from "../services/songRequestRepository";
import { broadcastReport, reportRange } from "../utils/broadcastReport";
import type { Sheet } from "../utils/broadcastChapters";
import type { StatRow } from "../utils/requestStats";
import { RequestRecap } from "./RequestRecap";

export function BroadcastReport({book,sheet,songs}:{book:string;sheet:Sheet;songs?:Song[]}) {
  const [rows,setRows] = useState<StatRow[]|null>();
  const [attempt,retry] = useState(0);
  const start = sheet.start;
  const end = reportRange(sheet)?.end;
  useEffect(()=>{
    if (end===undefined) return;
    const controller = new AbortController();
    const {signal} = controller;
    const timeout = window.setTimeout(() => {
      controller.abort();
      setRows(null);
    }, 8000);
    getAdminRequestRepository().recentForStats(book,signal,{start,end})
      .then(result=>{if (!signal.aborted) setRows(result);})
      .catch(()=>{if (!signal.aborted) setRows(null);})
      .finally(()=>window.clearTimeout(timeout));
    return ()=>{window.clearTimeout(timeout);controller.abort();};
  },[book,start,end,attempt]);
  const card = useMemo(()=>rows===undefined ? null : broadcastReport(sheet,rows),[sheet,rows]);

  return <section className="broadcast-report">
    {!card ? <p role="status">이번 방송의 신청곡을 확인하고 있어요…</p> : <>
    <p>{card.period} · {card.scope}</p>
    <dl>{card.metrics?.map(([label,value])=><div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}</dl>
    {rows===null && <button type="button" onClick={()=>{setRows(undefined);retry(n=>n+1);}}>신청 기록 다시 확인</button>}
    </>}
    {songs && <NextShow book={book} sheet={sheet} songs={songs}/>}
    {card && <>
    {card.total>0 && <>
      <h3>많이 신청한 곡</h3>
      <ol>{card.top.map((song,i)=><li key={i}><span>{song.title} · {song.artist}</span><b>{song.count}건</b></li>)}</ol>
    </>}
    {!!sheet.tracks?.length && <details>
      <summary>전체 선곡 보기 · {sheet.tracks.length}회</summary>
      <ol>{sheet.tracks.map((song,i)=><li key={i}><span>{i+1}. {song.title} · {song.artist}</span></li>)}</ol>
    </details>}
    <p>곡 기록은 첫 재생과 직접 추가를 합친 횟수예요. 완주 여부나 챕터 문구 수정은 반영하지 않아요. 신청은 기록 시간 안에 접수된 내역을 기준으로 해요.</p>
    {card.top.length ? <RequestRecap data={card} bookId={book}/> : <p>카드에 담을 곡이 없어요.</p>}
    </>}
  </section>;
}
