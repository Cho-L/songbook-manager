import { BroadcastChapters } from "./BroadcastChapters";
import { PerformanceReport } from "./PerformanceReport";
import type { Song } from "../types/song";
import { RequestRecap } from "./RequestRecap";
import { recapData } from "../utils/requestRecap";
import { useEffect, useMemo, useState } from "react";
import { RefreshCw } from "lucide-react";
import type { AdminRequestRepository } from "../services/songRequestRepository";
import type { RequestSource } from "../utils/songRequest";
import { requestStats, STATS_LIMIT, type StatRow } from "../utils/requestStats";
import "./RequestInsights.css";

interface Props {
  songs: Song[];
  repo: AdminRequestRepository;
  bookId: string;
  labels: Record<RequestSource, string>;
}

export function RequestInsights({ repo, bookId, labels, songs }: Props) {
  const [days, setDays] = useState<7 | 30>(7);
  const [day, setDay] = useState<number>();
  const [revision, refresh] = useState(0);
  const [snapshot, setSnapshot] = useState<{rows: StatRow[]; time: number} | "error" | null>(null);
  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    repo.recentForStats(bookId, signal).then(rows => {
      if (!signal.aborted) setSnapshot({ rows, time: Date.now() });
    }).catch(() => { if (!signal.aborted) setSnapshot("error"); });
    return () => controller.abort();
  }, [bookId, repo, revision]);

  const ready = snapshot && snapshot !== "error" ? snapshot : null;
  const stats = useMemo(() => ready && requestStats(ready.rows.slice(0, STATS_LIMIT), days, ready.time), [ready,days]);
  const recap = useMemo(() => ready && stats && recapData(stats,ready.time,ready.rows.length > STATS_LIMIT), [ready,stats]);
  const peak = stats ? Math.max(1, ...stats.daily.map(d => d.count)) : 1;
  return <section id="request-stats" className="insights" aria-label="신청곡 통계">
    <BroadcastChapters songs={songs} key={bookId} book={bookId} />
    {snapshot && <PerformanceReport songs={songs} bookId={bookId} snapshot={snapshot}/>}
    <div className="insight-bar">
      <h2>신청곡 통계</h2>
      {([7,30] as const).map(n => <button key={n} aria-pressed={n === days} onClick={() => { setDays(n); setDay(undefined); }}>최근 {n}일</button>)}
      <button aria-label="통계 새로고침" disabled={!snapshot} onClick={() => { setSnapshot(null); refresh(n => n + 1); }}><RefreshCw size={15}/></button>
    </div>
    {!snapshot ? <p role="status">기록을 불러오고 있어요.</p> : !stats || !ready ?
      <p role="alert">통계를 불러오지 못했어요. 통계 새로고침을 눌러 주세요.</p> :
      <>
        <p>{stats.daily[0].date} – {stats.daily[days-1].date} · 한국 시간 · {new Date(ready.time).toLocaleTimeString("ko-KR", { timeZone:"Asia/Seoul", hour:"2-digit", minute:"2-digit" })} 집계</p>
        {ready.rows.length > STATS_LIMIT && <p><strong>최근 {STATS_LIMIT}건 기준</strong> · 이보다 오래된 신청은 제외했어요.</p>}
        {!stats.total ? <div className="insight-empty">이 기간에 남아 있는 신청 기록이 없어요.</div> :
        <div className="insight-grid">
          <div>
            <dl>{[["총 신청",stats.total],["신청된 곡",stats.unique],["완료",stats.done],["대기·재생 중",stats.waiting]].map(([label,value]) =>
              <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}</dl>
            <div className="insight-bars" role="group" aria-label="날짜별 신청 건수">
              {stats.daily.map((d,i) => <button key={d.date} aria-label={d.date+" 신청 "+d.count+"건"}
                aria-pressed={day === i} onClick={() => setDay(day === i ? undefined : i)}>
                <i style={{height: d.count ? Math.max(5,d.count/peak*100)+"%" : "2px",opacity:d.count?1:.18}}/>
              </button>)}
            </div>
            <div className="insight-scale"><span>{stats.daily[0].date}</span><span aria-live="polite">{day === undefined ? "하루 최다 "+peak+"건" : stats.daily[day].date+" · "+stats.daily[day].count+"건"}</span><span>{stats.daily[days-1].date}</span></div>
          </div>
          <div>
            <h3>많이 신청한 곡</h3>
            <ol>{stats.top.map((s,i) => <li key={i}><b>{i+1}</b><div>{s.title}<small>{s.artist}</small></div><strong>{s.count}건</strong></li>)}</ol>
            <div className="insight-sources">{(Object.keys(labels) as RequestSource[]).map(k => stats.channels[k] > 0 &&
              <span key={k}>{labels[k]} {stats.channels[k]}건</span>)}</div>
          </div>
        </div>}
        <p>신청일 기준으로 취소·거절도 포함해요. 지운 기록과 보관 기간이 지난 SOOP 기록은 집계에서 빠질 수 있어요.</p>
        {stats.total > 0 && recap && <RequestRecap bookId={bookId} data={recap}/>}
      </>}
  </section>;
}
