import { useState } from "react";
import { autoRecordEnabled, setAutoRecord } from "../../utils/directPerformances";
import { notify } from "../ui/feedback";

export function RecordPerformance({ bookId, onComplete, external }: { bookId: string; external?: boolean; onComplete: () => void }) {
  const [enabled, setEnabled] = useState(() => autoRecordEnabled(bookId));
  return <details className="my-1 text-xs">
    <summary className="cursor-pointer py-1">{external ? "공연 기록 · 직접 완료" : <><span>공연 기록 · </span>자동 기록 {enabled ? "켜짐" : "꺼짐"}</>}</summary>
    <p className="my-1 leading-relaxed">{external ? "외부 반주의 재생 시간은 알 수 없어요. 노래를 다 부른 뒤 직접 완료 기록을 눌러 주세요." : "MR을 70% 이상 재생하고 끝나면 설정한 저장 위치에 기록해요. 공연·신청곡 통계에서 확인하거나 삭제할 수 있어요."}</p>
    <div className="flex flex-wrap items-center gap-3">
      {!external && <label className="flex items-center gap-1"><input type="checkbox" checked={enabled} onChange={e => {
        try { setAutoRecord(bookId,e.target.checked); setEnabled(e.target.checked); }
        catch { notify("저장 설정을 변경하지 못했어요.", "error"); }
      }}/>자동 기록</label>}
      <button type="button" className="rounded-lg border border-current px-3 py-2"
        onClick={onComplete}>직접 완료 기록</button>
    </div>
  </details>;
}
