import type { NextAction } from "../hooks/useNextRequest";
import { canRestore } from "../utils/nextRequest";
import "./NextRequest.css";

export function ReservationBar({ action, ids }: { action: NextAction; ids?:string[] }) {
  const { receipt, message, saving } = action;
  if (!receipt && !message && !saving) return null;
  const valid = receipt && (!ids || canRestore(receipt,ids));
  return <div className="next-receipt" role="status">
    {saving ? "순서 확인 중…" : <>
      {receipt && (valid ? <>
        <span>{receipt.source} 예약 · <b>{receipt.title}</b></span>
        <button type="button" onClick={() => void action.reserve({ undo:receipt, ids:receipt.order, title:receipt.title })}>예약 취소</button>
      </> : <span>대기열이 변경되어 이전 예약을 되돌릴 수 없어요.</span>)}
      {message && <span>{message}</span>}
      {(!valid || message) && <button type="button" onClick={() => action.dismiss(!!valid)}>닫기</button>}
    </>}
  </div>;
}
