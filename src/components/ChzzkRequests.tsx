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

export function ChzzkRequests({ onStatus, bookId, accepting, settingsDirty }: { onStatus: (label: string) => void; bookId: string; accepting: boolean; settingsDirty: boolean }) {
  const [params, setParams] = useSearchParams();
  const [status, setStatus] = useState<Status | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const pending = useRef<{ action: Action } | null>(null);
  const blockRedirect = useRef(settingsDirty);
  useLayoutEffect(() => { blockRedirect.current = settingsDirty; }, [settingsDirty]);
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
      if (response.status === 503) {
        setStatus(null);
        setError(action === "status" && !connected.current ? "" : "서버에서 치지직 연결을 준비 중이에요.");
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
    window.addEventListener("online", refresh);
    const timer = window.setInterval(() => {
      if (document.visibilityState === "visible" && connected.current && !pending.current) void run("status");
    }, 15000);
    return () => {
      document.removeEventListener("visibilitychange", refresh);
      window.removeEventListener("online", refresh);
      pending.current = null;
      window.clearTimeout(initial);
      window.clearInterval(timer);
    };
  }, [run]);

  const summary = callbackError && status && !status.connected ? "재연결 필요" : error || callbackError ? "확인 필요" : !status ? "" : busy ? "처리 중" :
    !status.connected ? "미연결" : accepting && status.accepting ? "접수 중" : "연결 · 꺼짐";
  useEffect(() => { onStatus(summary); }, [onStatus, summary]);

  if (!status && !error && !callbackError) return null;
  const button = "rounded-lg border border-current px-3 min-h-10 font-medium disabled:opacity-50";
  const last = status?.last;
  return (
    <section aria-label="치지직 채팅 신청" className="mb-4 rounded-xl border p-4 text-[13px]"
      style={{ backgroundColor: "var(--book-chrome-surface)", borderColor: "var(--book-chrome-border)" }}>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="font-semibold text-[15px]">치지직 채팅 신청</h2>
          <p className="mt-1"><strong>!신청 곡제목</strong>으로 한 곡이 정해지면 대기열에 들어가요. 투표 중에는 <strong>!투표 1</strong>처럼 후보 번호를 보내세요.</p>
        </div>
        {status?.connected ? (
          <div className="flex gap-2">
            <button className={button} disabled={busy || (!accepting && !status.accepting)}
              onClick={() => void run(status.accepting ? "disable" : "enable", status.connectionId)}>
              {status.accepting ? "채팅 접수 끄기" : "채팅 접수 켜기"}
            </button>
            <button className="px-2 underline" disabled={busy} onClick={() => void run("disconnect", status.connectionId)}>연결 해제</button>
          </div>
        ) : status && (
          <button className={button} disabled={busy || settingsDirty} onClick={() => void run("start")}>{callbackError ? "치지직 다시 연결" : "치지직 연결"}</button>
        )}
      </div>
      <div aria-live="polite" className="mt-2">
        {status?.connected && <p>
          <a className="underline" href={`https://chzzk.naver.com/${encodeURIComponent(status.channelId ?? "")}`}
            rel="noreferrer" target="_blank">{status.channelName || status.channelId}</a>
          {" · "}{!accepting ? "전체 접수 꺼짐" : status.accepting ? "채팅 접수 중" : "채팅 접수 꺼짐"}
        </p>}
        {status?.connected && !accepting && <p>‘시청자 신청곡 받기’를 켜고 저장해 주세요.</p>}
        {status && !status.connected && settingsDirty && <p>연결하기 전에 수정한 접수 설정을 먼저 저장해 주세요.</p>}
        {status && <p>연결은 최대 12시간 유지돼요. 방송을 마치면 연결을 해제해 주세요.</p>}
        {last && <p>최근 채팅 · {chatFeedback(last)}</p>}
        {callbackError && <p>{callbackError}</p>}
        {error && <p>{error} <button className="underline" onClick={() => void run("status")}>다시 확인</button></p>}
      </div>
    </section>
  );
}
