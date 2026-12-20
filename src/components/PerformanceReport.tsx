import { WeeklyReport } from "./WeeklyReport";
import { useMemo, useState } from "react";
import type { Song } from "../types/song";
import type { StatRow } from "../utils/requestStats";
import { PerformanceArchive } from "./PerformanceArchive";
import { deleteCloud } from "../services/performanceArchive";
import { useArchive } from "../hooks/useDirectPlays";
import { directRows, removePlay, type DirectPlay } from "../utils/directPerformances";
import { performanceReport } from "../utils/performanceReport";
import { RequestRecap } from "./RequestRecap";
import { confirmAsync, notify } from "./ui/feedback";

export function PerformanceReport({songs, bookId, snapshot}: {
  songs:Song[]; bookId:string; snapshot:{rows:StatRow[];time:number} | "error";
}) {
  const [days, setDays] = useState<1 | 7 | 30>(1);
  const archive = useArchive(bookId);
  const {plays} = archive;
  const [opened] = useState(Date.now);
  const now = Math.max(snapshot === "error" ? opened : snapshot.time, plays.at(-1)?.time ?? 0);
  const direct = useMemo(() => directRows(plays,songs,bookId), [plays,songs,bookId]);
  const {card, requested, start} = useMemo(() => performanceReport(
    snapshot === "error" ? [] : snapshot.rows, direct,
    now,days
  ),[snapshot,now,direct,days]);
  const titles = new Map(songs.filter(s => s.ownerId === bookId).map(s => [s.id,s.title]));
  const list = plays.filter(p => p.time >= start).reverse();
  async function remove(play: DirectPlay) {
    const synced = archive.cloud.includes(play);
    if (!await confirmAsync({confirmLabel:"삭제",title:"이 공연 기록을 삭제할까요?",message:synced ? "계정과 이 브라우저에 중복 저장된 같은 기록을 삭제해요. 다른 기기에만 있는 미전송 기록은 남아요." : "이 브라우저의 기록 한 건만 지워요. 노래책과 신청 내역은 유지돼요."})) return;
    try {
      if (synced) await deleteCloud(bookId,archive.cloud,play);
      else removePlay(bookId,play);
    }
    catch { notify("기록을 삭제하지 못했어요.", "error"); }
  }
  return <>
    {snapshot !== "error" && !archive.loading && <WeeklyReport rows={snapshot.rows} direct={direct} now={now} partial={archive.failed}/>}
    <section className="mb-6 border-b border-[var(--desk-line)] pb-5" aria-label="내 공연 기록">
    <div className="insight-bar">
      <h2>내 공연 기록</h2>
      {([1,7,30] as const).map(n => <button key={n} aria-pressed={days === n} onClick={() => setDays(n)}>{n === 1 ? "오늘" : n + "일"}</button>)}
    </div>
    <p>{card.period} · {card.scope}</p>
    {snapshot === "error" && <p role="alert">신청 기록을 불러오지 못해 직접 공연만 보여줘요.</p>}
    <div className="insight-grid">
      <dl>
        <div><dt>완료 기록</dt><dd>{card.total}</dd></div>
        <div><dt>직접 선곡</dt><dd>{card.done}</dd></div>
        <div><dt>신청 완료</dt><dd>{snapshot === "error" ? "–" : requested}</dd></div>
        <div><dt>곡 수</dt><dd>{card.unique}</dd></div>
      </dl>
      {card.total > 0 ? <ol aria-label="많이 부른 곡">{card.top.map((s,i) =>
        <li key={i}><b>{i+1}</b><div>{s.title}<small>{s.artist}</small></div><strong>{s.count}회</strong></li>)}</ol> :
        <p>노래 부르기나 공연 모드에서 곡을 완료하면 여기에 표시돼요.</p>}
    </div>
    <p>자동 기록은 MR을 70% 이상 재생한 뒤 영상이 끝난 경우예요. 실제로 노래했는지는 확인하지 않아요.</p>
    <PerformanceArchive bookId={bookId} archive={archive} titles={titles} now={now}/>
    {list.length > 0 && <details className="mt-3 text-sm">
      <summary className="cursor-pointer">직접 선곡 기록 관리 · {list.length}건</summary>
      <div className="max-h-52 overflow-auto">
        {list.map(play => <div className="flex items-center gap-3 py-2" key={play.songId+":"+play.time}>
          <span className="min-w-0 flex-1 truncate">{titles.get(play.songId) ?? "찾을 수 없는 곡"}</span>
          <small>{new Date(play.time).toLocaleString("ko-KR",{month:"numeric",day:"numeric",hour:"2-digit",minute:"2-digit",timeZone:"Asia/Seoul"})}</small>
          <small>{archive.cloud.includes(play) ? "계정" : "기기"}</small>
          <button disabled={archive.loading} className="px-2 py-1 underline" onClick={() => void remove(play)}>삭제</button>
        </div>)}
      </div>
    </details>}
    {card.total > 0 && snapshot !== "error" && !archive.loading && !archive.failed && <RequestRecap bookId={bookId} data={card}/>}
  </section></>;
}
