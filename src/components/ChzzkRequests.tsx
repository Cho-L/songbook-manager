import { useChatIntake } from "../hooks/useChatIntake";
import { chatIntake, type Intake } from "../utils/chatIntake";
import { soopConnection } from "../services/soopConnection";
import { useSyncExternalStore, useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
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
  lastAt?: number;
  recovering?: boolean;
}
const callbackErrors: Record<string, string> = {
  failed: "치지직 연결에 실패했어요. 계정과 채팅 읽기 권한을 확인해 주세요.",
  expired: "연결 요청이 만료됐어요. 다시 연결해 주세요.",
  taken: "이미 다른 노래책에 연결된 채널이에요. 기존 연결을 먼저 해제해 주세요.",
};

type Props = { bookId:string; summaryOnly?:boolean } & (
  | { compact:true; onStatus?:never; accepting?:never; settingsDirty?:never }
  | { compact?:false; onStatus:(label:string)=>void; accepting:Intake; settingsDirty:boolean }
);

export function ChzzkRequests({ onStatus, bookId, accepting, settingsDirty, compact, summaryOnly }: Props) {
  const soop = useSyncExternalStore(soopConnection.subscribe, soopConnection.get);
  const preserveTab = soop.state.busy || !!soop.state.channelId;
  const settingsUrl = "/books/" + encodeURIComponent(bookId) + "/requests?panel=settings";
  const [params, setParams] = useSearchParams();
  const [status, setStatus] = useState<Status | null>(null);
  const [error, setError] = useState("");
  const [offline, setOffline] = useState(!navigator.onLine);
  const [failures, setFailures] = useState(0);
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
    if (!supabase || !navigator.onLine) return;
    if (pending.current && (action === "status" || pending.current.action !== "status")) return;
    const request = { action };
    pending.current = request;
    if (action !== "status") {
      setBusy(true);
      setCallbackError("");
    }
    try {
      const signal = AbortSignal.timeout(12000);
      const { data } = await Promise.race([
        supabase.auth.getSession(),
        new Promise<never>((_,reject)=>signal.addEventListener("abort",()=>reject(signal.reason),{once:true})),
      ]);
      if (pending.current !== request) return;
      if (data.session?.user.id !== bookId) throw new Error();
      const response = await fetch(`/api/chzzk/${action}?book=${encodeURIComponent(bookId)}`, {
        method: "POST", headers: { Authorization: "Bearer " + data.session.access_token,
          ...(connectionId && { "X-Chzzk-Connection": connectionId }) },
        signal, redirect: "error",
      });
      if (pending.current !== request) return;
      if (response.status === 409) {
        setStatus(null);
        setError("다른 화면에서 연결 상태가 변경됐어요. 다시 확인해 주세요.");
        return;
      }
      if (response.status === 503) {
        setStatus(null);
        setError("서버에서 치지직 연결을 준비 중이에요.");
        if (action === "status") setFailures(n => n + 1);
        return;
      }
      if (!response.ok) throw new Error();
      const result = await response.json();
      if (pending.current !== request) return;
      if (action === "start") {
        const login = new URL(result.url);
        if (login.origin !== "https://chzzk.naver.com" || login.pathname !== "/account-interlock") throw new Error();
        if (blockRedirect.current) return;
        const live = soopConnection.get().state;
        if (live.channelId || live.busy) {
          setError("SOOP을 유지하려면 새 탭에서 치지직을 연결해 주세요.");
          return;
        }
        window.location.assign(login.href);
        return;
      }
      if (typeof result.connected !== "boolean" || (result.connected && !result.connectionId)) throw new Error();
      const marker = "songbook:chzzk-active:"+bookId;
      let previouslyConnected = connected.current;
      try {
        previouslyConnected ||= sessionStorage.getItem(marker) === "1";
        if (result.connected) sessionStorage.setItem(marker, "1");
        else sessionStorage.removeItem(marker);
      } catch { /* Session storage can be disabled. */ }
      if (previouslyConnected && !result.connected && action === "status") {
        setCallbackError("연결이 종료됐어요. 채팅 신청을 받으려면 다시 연결해 주세요.");
      }
      if (result.connected || action === "disconnect") setCallbackError("");
      setFailures(0);
      connected.current = result.connected;
      setStatus(result);
      setError("");
    } catch {
      if (pending.current !== request) return;
      setStatus(null);
      if (action === "status") setFailures(n => n + 1);
      setError("치지직 연결 상태를 확인하지 못했어요. 다시 확인해 주세요.");
    } finally {
      if (pending.current === request) pending.current = null;
      if (action !== "status" && !pending.current) setBusy(false);
    }
  }, [bookId]);

  useEffect(() => {
    if (!compact && params.has("chzzk")) {
      const next = new URLSearchParams(params);
      next.delete("chzzk");
      next.set("panel","settings");
      setParams(next, { replace: true });
    }
  }, [params, setParams, compact]);

  useEffect(() => {
    const suspend = () => {
      // Ignore any pre-disconnect status response. Never replay a user action.
      setOffline(true);
      pending.current = null;
      setBusy(false);
      if (!supabase) return;
      setStatus(null);
      setError("인터넷 연결이 끊겼어요. 온라인으로 돌아오면 다시 확인해요.");
    };
    const initial = window.setTimeout(() => navigator.onLine ? void run("status") : suspend(), 0);
    window.addEventListener("offline", suspend);
    const refresh = () => {
      setOffline(!navigator.onLine);
      if (document.visibilityState === "visible") void run("status");
    };
    document.addEventListener("visibilitychange", refresh);
    window.addEventListener("online", refresh);
    window.addEventListener("focus", refresh);
    const timer = window.setInterval(() => {
      if (document.visibilityState === "visible" && connected.current && !pending.current) void run("status");
    }, 15000);
    return () => {
      document.removeEventListener("visibilitychange", refresh);
      window.removeEventListener("offline", suspend);
      window.removeEventListener("online", refresh);
      window.removeEventListener("focus", refresh);
      pending.current = null;
      window.clearTimeout(initial);
      window.clearInterval(timer);
    };
  }, [run]);

  // A second device can connect while this tab stays in the foreground.
  // Keep unknown/error states on their separate, bounded retry schedule.
  useEffect(() => {
    if (status?.connected !== false) return;
    const timer = window.setInterval(() => {
      if (!document.hidden && !pending.current) void run("status");
    }, 30000);
    return () => window.clearInterval(timer);
  }, [status?.connected, run]);

  // A failed first read has no established connection for the regular poll.
  useEffect(() => {
    if (!failures || failures > 3 || connected.current) return;
    const timer = window.setTimeout(() => {
      if (!document.hidden) void run("status");
    }, [5000, 15000, 30000][failures - 1]);
    return () => window.clearTimeout(timer);
  }, [failures, run]);

  const stageIntake = useChatIntake(compact && status?.connected ? bookId : undefined);
  const summary = offline && supabase ? "오프라인" : callbackError && status && !status.connected ? "재연결 필요" : error || callbackError ? "확인 필요" : !status ? "" : busy ? "처리 중" :
    !status.connected ? "미연결" : status.recovering ? "재연결 중" : chatIntake(compact ? stageIntake : accepting, status.accepting);
  useEffect(() => { onStatus?.(summary); }, [onStatus, summary]);

  if (summaryOnly) return <div className="flex justify-between gap-2"><span>치지직</span><span>{summary || "상태 미확인"}</span></div>;
  if (!status && !error && !callbackError) return null;
  const button = "rounded-lg border border-current px-3 min-h-10 font-medium disabled:opacity-50";
  const last = status?.last;
  const recent = !status?.recovering && last && <span>{last === "interrupted" ? "연결 중단" : "최근 처리"} {status?.lastAt && new Date(status.lastAt).toLocaleTimeString("ko-KR")} · {chatFeedback(last)}</span>;
  if (compact) {
    if (!status?.connected && !error && !callbackError) return null;
    return <div className="mb-2 flex flex-wrap items-center gap-2 rounded-xl bg-[#201b30] px-3 py-2 text-xs text-white" role="status">
      <b>치지직 · {summary}</b>
      {status?.recovering ? "일부 신청이 누락될 수 있어요." : recent}
      <a href={settingsUrl} target="_blank" rel="noreferrer" className="underline">새 탭에서 설정</a>
    </div>;
  }
  return (
    <section aria-label="치지직 채팅 신청" className="mb-4 rounded-xl border p-4 text-[13px]"
      style={{ backgroundColor: "var(--book-chrome-surface)", borderColor: "var(--book-chrome-border)" }}>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="font-semibold text-[15px]">치지직 채팅 신청</h2>
          <p className="mt-1"><strong>!신청 곡제목</strong>으로 한 곡이 정해지면 대기열에 들어가요. 동명곡은 <strong>!신청 제목 / 가수</strong>로 구분해요. 투표 중에는 <strong>!투표 1</strong>처럼 후보 번호를 보내세요.</p>
        </div>
        {status?.connected ? (
          <div className="flex gap-2">
            <button className={button} disabled={busy || ((!accepting || status.recovering) && !status.accepting)}
              onClick={() => void run(status.accepting ? "disable" : "enable", status.connectionId)}>
              {status.accepting ? "채팅 접수 끄기" : "채팅 접수 켜기"}
            </button>
            <button className="px-2 underline" disabled={busy} onClick={() => void run("disconnect", status.connectionId)}>연결 해제</button>
          </div>
        ) : status && preserveTab ? (
          <a className={button+" inline-flex items-center"} target="_blank" rel="noreferrer" href={settingsUrl}>새 탭에서 치지직 연결</a>
        ) : status && (
          <button className={button} disabled={busy || settingsDirty} onClick={() => void run("start")}>{callbackError ? "치지직 다시 연결" : "치지직 연결"}</button>
        )}
      </div>
      <div aria-live="polite" className="mt-2">
        {status?.connected && <p>
          <a className="underline" href={`https://chzzk.naver.com/${encodeURIComponent(status.channelId ?? "")}`}
            rel="noreferrer" target="_blank">{status.channelName || status.channelId}</a>
          {" · "}{status.recovering ? "다시 연결 중 · 일부 신청이 누락될 수 있어요" : summary}
        </p>}
        {status?.connected && accepting === false && <p>‘시청자 신청곡 받기’를 켜고 저장해 주세요.</p>}
        {status && !status.connected && settingsDirty && <p>연결하기 전에 수정한 접수 설정을 먼저 저장해 주세요.</p>}
        {status && <p>연결은 최대 12시간 유지돼요. 방송을 마치면 연결을 해제해 주세요.</p>}
        {preserveTab && status && !status.connected && <p>이 탭은 SOOP에 사용 중이에요. 새 탭에서 치지직 연결과 접수 켜기를 마치고 돌아오세요.</p>}
        {recent && <p>{recent}</p>}
        {callbackError && <p>{callbackError}</p>}
        {error && <p>{error} {!offline && <button className="underline" onClick={() => void run("status")}>다시 확인</button>}</p>}
      </div>
    </section>
  );
}
