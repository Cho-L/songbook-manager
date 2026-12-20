import { useMemo } from "react";
import { STATS_LIMIT, weeklyReport, type StatRow } from "../utils/requestStats";

function Leader({ label, entry, unit }: {
  label: string; entry: ReturnType<typeof weeklyReport>["requested"]; unit: string;
}) {
  return <div>
    <small>{label}</small>
    {entry ? <>
      <strong>{entry.title}</strong>
      <span>{entry.artist} · {entry.count}{unit}{entry.ties > 0 && ` · 공동 1위 외 ${entry.ties}곡`}</span>
    </> : <strong>기록 없음</strong>}
  </div>;
}

export function WeeklyReport({ rows, direct, now, partial }: {
  rows: StatRow[]; direct: StatRow[]; now: number; partial: boolean;
}) {
  const report = useMemo(() => weeklyReport(rows,direct,now),[rows,direct,now]);
  const delta = report.previous === null ? null : report.total - report.previous;
  return <section className="weekly-report" aria-label="주간 방송 리포트">
    <div className="insight-bar"><h2>주간 방송 리포트</h2><small>{report.period} · 어제까지 7일</small></div>
    <div className="weekly-highlights">
      <div><small>시청자 신청</small><strong>{report.total}건</strong>
        <span>{delta === null ? "비교할 기록 부족" : delta === 0 ? "직전 7일과 동일" :
          `직전 7일보다 ${Math.abs(delta)}건 ${delta > 0 ? "증가" : "감소"}`}</span>
      </div>
      <Leader label="시청자 신청 1위" entry={report.requested} unit="건"/>
      <Leader label="완료 기록 1위" entry={report.performed} unit="회"/>
    </div>
    <p>한국 시간 기준 · 시청자 신청은 신청일 기준으로 승인·재생·완료만 집계해요. 완료 기록은 직접 선곡도 포함해 완료일로 계산해요.</p>
    {(partial || rows.length > STATS_LIMIT) && <p role="status">
      {rows.length > STATS_LIMIT && "신청은 최신 500건만 반영했어요. "}{partial && "계정 공연 기록을 불러오지 못했어요. "}일부 기록이 빠질 수 있어요.
    </p>}
  </section>;
}
