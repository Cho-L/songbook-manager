import { useRef, useState } from "react";
import { supabase } from "../services/supabaseClient";
import { reservationFor, type Reservation } from "../utils/nextRequest";

type Pick = { title:string; ids:string[] } & (
  { poll:string; choice:number } | { request:string } | { undo:Reservation }
);

export function useNextRequest(book:string, refresh?:()=>Promise<void>) {
  const [receipt, setReceipt] = useState<Reservation|null>(null);
  const [message, setMessage] = useState("");
  const [saving, setSaving] = useState(false);
  const lock = useRef(false);

  async function reserve(pick:Pick) {
    if (!supabase || lock.current) return;
    lock.current = true;
    setSaving(true);
    setMessage("");
    try {
      const { data, error } = await supabase.rpc("queue_next_request", {
        p_book:book, p_expected:pick.ids,
        p_request:"undo" in pick ? pick.undo.order[0] : "request" in pick ? pick.request : null,
        p_poll:"poll" in pick ? pick.poll : null, p_choice:"poll" in pick ? pick.choice : null,
        p_restore:"undo" in pick ? pick.undo.restore : null,
      });
      if (error || typeof data !== "string" || !pick.ids.includes(data)) {
        setMessage(error?.code === "PGRST202" ? "예약 기능을 준비 중이에요." :
          "예약을 변경하지 못했어요. 최신 대기열과 선정 결과를 확인해 주세요.");
        return;
      }
      if ("undo" in pick) {
        setReceipt(null);
        setMessage("예약 전 순서로 되돌렸어요.");
      } else {
        const next = reservationFor(pick.ids, data, pick.title, "poll" in pick ? "투표" : "룰렛");
        if (next) setReceipt(next);
        else setMessage("이미 다음 곡이에요.");
      }
      try {
        const bc = new BroadcastChannel("songbook-request-queue");
        bc.postMessage(book);
        bc.close();
      } catch { /* Other views also poll the queue. */ }
    } catch {
      setMessage("저장 결과를 확인하지 못했어요. 대기열을 확인해 주세요.");
    } finally {
      try { await refresh?.(); }
      finally { lock.current = false; setSaving(false); }
    }
  }
  return { reserve, receipt, message, saving, dismiss: (keepReceipt:boolean) => { if (!keepReceipt) setReceipt(null); setMessage(""); } };
}

export type NextAction = ReturnType<typeof useNextRequest>;
