import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { supabase } from "../services/supabaseClient";
import { chatFeedback } from "../utils/chatFeedback";

type Action = "status" | "start" | "enable" | "disable" | "disconnect";
interface Status {
  connected: boolean;
  accepting?: boolean;
  channelId?: string;
  channelName?: string;
  connectionId?: string;
  last?: string;
}
const callbackErrors: Record<string, string> = {
  failed: "치지직 연결에 실패했어요. 계정과 채팅 읽기 권한을 확인해 주세요.",
  expired: "연결 요청이 만료됐어요. 다시 연결해 주세요.",
  taken: "이미 다른 노래책에 연결된 채널이에요. 기존 연결을 먼저 해제해 주세요.",
};

export function ChzzkRequests({ bookId, accepting, settingsDirty, soopActive }: { soopActive: boolean; bookId: string; accepting: boolean; settingsDirty: boolean }) {
  const [params, setParams] = useSearchParams();
  const [status, setStatus] = useState<Status | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const pending = useRef<{ action: Action } | null>(null);
  const blockRedirect = useRef(settingsDirty || soopActive);
  useLayoutEffect(() => { blockRedirect.current = settingsDirty || soopActive; }, [settingsDirty, soopActive]);
  const connected = useRef(false);
  const [callbackError, setCallbackError] = useState(() => {
    const key = params.get("chzzk") ?? "";
    return Object.hasOwn(callbackErrors, key) ? callbackErrors[key] : "";
  });

  const run = useCallback(async (action: Action, connectionId?: string) => {
    if (!supabase) return;
    if (pending.current && (action === "status" || pending.current.action !== "status")) return;
    const request = { action };
    pending.current = request;
    if (action !== "status") {
      setBusy(true);
      setCallbackError("");
    }
    try {
      const { data } = await supabase.auth.getSession();
      if (pending.current !== request) return;
      if (data.session?.user.id !== bookId) throw new Error();
      const response = await fetch(`/api/chzzk/${action}?book=${encodeURIComponent(bookId)}`, {
        method: "POST", headers: { Authorization: "Bearer " + data.session.access_token,
          ...(connectionId && { "X-Chzzk-Connection": connectionId }) },
        signal: AbortSignal.timeout(12000), redirect: "error",
      });
      if (pending.current !== request) return;
      if (response.status === 409) {
        setStatus(null);
        setError("다른 화면에서 연결 상태가 변경됐어요. 다시 확인해 주세요.");
        return;
      }
      if (response.status === 503 || response.status === 404) {
        setStatus(null);
        setError(connected.current || action !== "status" ? "치지직 연결을 사용할 수 없어요." : "");
        return;
      }
      if (!response.ok) throw new Error();
      const result = await response.json();
      if (pending.current !== request) return;
      if (action === "start") {
        const login = new URL(result.url);
        if (login.origin !== "https://chzzk.naver.com" || login.pathname !== "/account-interlock") throw new Error();
        if (blockRedirect.current) return;
        window.location.assign(login.href);
        return;
      }
      if (typeof result.connected !== "boolean" || (result.connected && !result.connectionId)) throw new Error();
      if (connected.current && !result.connected && action === "status") {
        setCallbackError("연결이 종료됐어요. 채팅 신청을 받으려면 다시 연결해 주세요.");
      }
      if (result.connected) setCallbackError("");
      connected.current = result.connected;
      setStatus(result);
      setError("");
    } catch {
      if (pending.current !== request) return;
      setStatus(null);
      setError("치지직 연결 상태를 확인하지 못했어요. 다시 확인해 주세요.");
    } finally {
      if (pending.current === request) pending.current = null;
      if (action !== "status") setBusy(false);
    }
  }, [bookId]);

  useEffect(() => {
    if (params.has("chzzk")) {
      const next = new URLSearchParams(params);
      next.delete("chzzk");
      setParams(next, { replace: true });
    }
  }, [params, setParams]);

  useEffect(() => {
    const initial = window.setTimeout(() => void run("status"), 0);
    const refresh = () => {
      if (document.visibilityState === "visible") void run("status");
    };
    document.addEventListener("visibilitychange", refresh);
    const timer = window.setInterval(() => {
      if (document.visibilityState === "visible" && connected.current && !pending.current) void run("status");
    }, 15000);
    return () => {
      document.removeEventListener("visibilitychange", refresh);
      pending.current = null;
      window.clearTimeout(initial);
      window.clearInterval(timer);
    };
  }, [run]);

  if (!status && !error && !callbackError) return null;
  const button = "rounded-lg border border-current px-3 min-h-10 font-medium disabled:opacity-50";
  const last = status?.last;
  const live = status?.connected && accepting && status.accepting;
  const label = busy ? "처리 중" : !status ? "확인 필요" : !status.connected ? (callbackError ? "재연결 필요" : "미연결")
    : !accepting ? "전체 접수 꺼짐" : live ? "채팅 접수 중" : "연결됨 · 접수 꺼짐";
  return (
    <section aria-label="치지직 채팅 신청" className="flex flex-col gap-2 rounded-xl border p-4 text-[13px] leading-relaxed"
      style={{ backgroundColor: "var(--book-chrome-surface)", borderColor: "var(--book-chrome-border)", color: "var(--book-chrome-text)" }}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="font-semibold text-[15px]">치지직 채팅 신청</h2>
        <span role="status" className="inline-flex items-center gap-1.5 rounded-full border border-current px-2 py-0.5 text-xs font-medium">
          <span aria-hidden className={`size-2 rounded-full ${live && !busy ? "bg-emerald-500" : "bg-current opacity-50"}`} />{label}
        </span>
      </div>
      {status?.connected && <p className="break-all">연결 채널 · <a className="underline" href={`https://chzzk.naver.com/${encodeURIComponent(status.channelId ?? "")}`}
        rel="noreferrer" target="_blank">{status.channelName || status.channelId}</a></p>}
      <details className="text-xs">
        <summary className="cursor-pointer">신청 방법과 연결 시간</summary>
        <p>접수 중에 <strong>!신청 곡제목</strong>을 보내면 확인 대기에 추가돼요.</p>
        <p style={{ color: "var(--book-chrome-muted)" }}>연결은 최대 12시간 유지돼요. 방송을 마치면 연결을 해제해 주세요.</p>
      </details>
      <div aria-live="polite" className="space-y-1 empty:hidden">
        {status?.connected && !accepting && <p>접수 설정에서 ‘시청자 신청곡 받기’를 켜고 저장해 주세요.{status.accepting && " 치지직 접수도 다시 시작돼요."}</p>}
        {status && !status.connected && settingsDirty && <p>연결하기 전에 수정한 접수 설정을 먼저 저장해 주세요.</p>}
        {status && !status.connected && soopActive && <p>SOOP 연결을 유지하려면 <a className="underline" href={`/books/${bookId}/requests`} target="_blank" rel="noreferrer">새 탭에서 치지직을 연결</a>해 주세요.</p>}
        {last && <p>최근 신청 · {chatFeedback(last)}</p>}
        {callbackError && <p>{callbackError}</p>}
        {error && <p>{error} <button className="underline" onClick={() => void run("status")}>다시 확인</button></p>}
      </div>
      <div className="mt-auto flex flex-wrap items-center gap-2 pt-1">
        {status?.connected ? (
          <>
            <button className={button} disabled={busy || (!accepting && !status.accepting)}
              onClick={() => void run(status.accepting ? "disable" : "enable", status.connectionId)}>
              {status.accepting ? "치지직 접수 끄기" : "치지직 접수 켜기"}
            </button>
            <button className="px-2 underline min-h-10" disabled={busy} onClick={() => void run("disconnect", status.connectionId)}>치지직 연결 해제</button>
          </>
        ) : status && (
          <button className={button} disabled={busy || settingsDirty || soopActive} onClick={() => void run("start")}>{callbackError ? "치지직 다시 연결" : "치지직 연결"}</button>
        )}
      </div>
    </section>
  );
}
