import { useState } from "react";
import type { useArchive } from "../hooks/useDirectPlays";
import { changeSync, deleteCloud, uploadPlays } from "../services/performanceArchive";
import { isSupabaseConfigured } from "../services/supabaseClient";
import { historyChanged } from "../utils/directPerformances";
import { archiveLimit, localOnly, performanceTrend, trendDelta } from "../utils/performanceArchive";
import { confirmAsync, notify } from "./ui/feedback";

export function PerformanceArchive({bookId, archive, titles, now}: {
  bookId:string; archive:ReturnType<typeof useArchive>; titles:Map<string,string>; now:number;
}) {
  const [busy,setBusy] = useState(false);
  if (!isSupabaseConfigured) return null;
  const { enabled, failed, loading, local, cloud, plays } = archive;
  const eligible = localOnly(local, cloud).filter(play => titles.has(play.songId));
  const recorded = plays.filter(p=>titles.has(p.songId));
  const groups = performanceTrend(recorded,now);
  const max = Math.max(1,...groups.map(g=>g.count));
  const delta = trendDelta(recorded, now, cloud.length >= archiveLimit);
  async function action(kind:"toggle"|"transfer"|"clear") {
    if (busy) return;
    const question = kind === "transfer" ? {
      title: `기기 기록 ${eligible.length}건을 계정으로 옮길까요?`,
      message:"저장이 확인된 기록만 이 브라우저에서 지워요. 같은 곡의 1분 이내 기록은 한 건으로 합쳐요.",
      confirmLabel:"계정으로 옮기기",
    } : kind === "clear" ? {
      title:"계정의 직접 공연 기록을 모두 지울까요?",
      message:"90일보다 오래된 기록도 모든 기기에서 삭제돼요. 이 브라우저의 중복 사본도 지워요. 기기에만 남은 기록과 시청자 신청은 유지돼요. 되돌릴 수 없어요.",
      confirmLabel:"계정 기록 전체 삭제",
    } : {
      title:"이 브라우저에서 계정 저장을 켤까요?",
      message:"앞으로 직접 부른 곡의 ID와 완료 시각을 본인 계정에 삭제할 때까지 저장해요. 기존 기록은 직접 옮길 수 있어요. 다른 기기에서도 이 설정을 켜면 함께 볼 수 있어요.",
      confirmLabel:"계정 저장 켜기",
    };
    if (!(kind === "toggle" && enabled) && !await confirmAsync(question)) return;
    setBusy(true);
    try {
      if (kind === "toggle") changeSync(bookId,!enabled);
      if (kind === "transfer") await uploadPlays(bookId,eligible);
      if (kind === "clear") await deleteCloud(bookId,cloud);
    } catch { notify("계정 저장을 처리하지 못했어요. 기기 기록을 유지해요.", "error"); }
    finally { setBusy(false); }
  }
  return <div className="mt-4 rounded-xl border border-[var(--desk-line)] p-4">
    <div className="insight-bar">
      <strong className="mr-auto">직접 선곡 · {enabled ? "계정 저장" : "기기 저장"}</strong>
      <button disabled={busy} onClick={()=>void action("toggle")}>계정 저장 {enabled ? "끄기" : "켜기"}</button>
    </div>
    {!enabled ? <p>이 브라우저에만 최근 30일, 최대 1,000건을 보관해요. 계정 저장을 끄면 이전 계정 기록은 그대로 남아요.</p> :
      failed ? <p role="alert">계정 연결을 확인할 수 없어 기기 기록만 표시해요. <button className="underline" onClick={()=>window.dispatchEvent(new Event(historyChanged))}>다시 시도</button></p> :
      loading ? <p role="status">계정 기록 확인 중…</p> : <>
        <p>최근 90일 · 직접 선곡 추이{cloud.length >= archiveLimit && " · 계정 최신 5,000건 한정"}</p>
        <div className="mt-2 grid grid-cols-3 gap-3">
          {groups.map((g,i)=><div key={i} className="min-w-0">
            <small>{["60~89일 전","30~59일 전","최근 30일"][i]}</small>
            <div className="my-2 flex h-14 items-end rounded bg-[var(--desk-panel)]">
              <div className="w-full rounded bg-[var(--highlight)]" style={{height:(g.count/max*100)+"%"}}/>
            </div>
            <strong>{g.count}회</strong><small className="block">{g.days}일 · {g.unique}곡</small>
          </div>)}
        </div>
        {delta === null ? <p>{cloud.length >= archiveLimit ? "조회 한도에 도달해 기간 비교를 생략했어요." :
          "기록이 60일간 쌓이면 이전 30일과 비교해 드려요."}</p> :
          <p>이전 30일 대비 {delta ? Math.abs(delta) + "회 " + (delta > 0 ? "증가" : "감소") : "변화 없음"} · 한국 시간 기준으로 남아 있는 기록만 비교해요.</p>}
        <p>기기와 계정의 직접 선곡만 합산해요. 저장을 끄더라도 계정 기록은 삭제할 때까지 남아요.</p>
        <div className="mt-3 flex flex-wrap gap-4 text-xs">
          {!!eligible.length && <button className="underline" disabled={busy} onClick={()=>void action("transfer")}>기기 기록 {eligible.length}건 계정으로 옮기기</button>}
          <button className="underline" disabled={busy} onClick={()=>void action("clear")}>계정 기록 전체 삭제</button>
        </div>
      </>}
  </div>;
}
