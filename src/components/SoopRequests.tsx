import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { chatIntake, type Intake } from "../utils/chatIntake";
import { isSupabaseConfigured } from "../services/supabaseClient";
import { soopConnection } from "../services/soopConnection";
import { soopApi, type SoopState } from "../services/soopSession";

const none: SoopState = {};

export function SoopRequests({ onStatus, bookId, accepting, onQueued }: { onStatus: (label: string) => void; bookId: string; accepting: Intake; onQueued: () => void }) {
  const connection = useSyncExternalStore(soopConnection.subscribe, soopConnection.get);
  const mine = connection.book === bookId;
  const state = mine ? connection.state : none;
  const [configError,setConfigError] = useState(false);
  const [attempt,retry] = useState(0);
  const [configured, setClientId] = useState("");
  const clientId = configured || (mine ? connection.clientId : "");
  const notifyQueued = useRef(onQueued);
  useEffect(() => { notifyQueued.current = onQueued; }, [onQueued]);
  useEffect(() => soopConnection.onQueued((book) => { if (book === bookId) notifyQueued.current(); }), [bookId]);
  const activeSession = Boolean(state.channelId || state.busy);
  useEffect(() => {
    if (!isSupabaseConfigured) return;
    let active = true;
    void soopApi(bookId, "config").then((result) => {
      if (active && result.clientId) setClientId(result.clientId);
    }).catch(() => { if (active) setConfigError(true); });
    // 연결은 끊지 않는다. 재생 화면으로 옮겨도 채팅 신청을 계속 받아야 한다.
    return () => { active = false; };
  }, [bookId,attempt]);

  const summary = !clientId ? (configError ? "확인 필요" : "") : state.offline ? "오프라인" : state.checking ? "연결 확인 중" : state.busy ? "처리 중" : !state.channelId ?
    (state.notice ? "재연결 필요" : "미연결") : chatIntake(accepting, state.enabled);
  useEffect(() => { onStatus(summary); }, [onStatus, summary]);
  if (!clientId) return configError ? <p role="alert">SOOP 연결 설정을 확인하지 못했어요.{" "}
    <button className="underline" onClick={()=>{setConfigError(false);retry(n=>n+1);}}>다시 확인</button></p> : null;
  const button = "rounded-lg border border-current px-3 min-h-10 font-medium disabled:opacity-50";
  const live = summary === "접수 중";
  const label = state.offline ? "오프라인" : state.checking ? "연결 확인 중" : state.busy ? (state.channelId ? "처리 중" : "연결 중")
    : !state.channelId ? (state.notice ? "재연결 필요" : "미연결")
    : summary;
  return (
    <section aria-label="SOOP 채팅 신청" className="flex flex-col gap-2 rounded-xl border p-4 text-[13px] leading-relaxed"
      style={{ backgroundColor: "var(--book-chrome-surface)", borderColor: "var(--book-chrome-border)", color: "var(--book-chrome-text)" }}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="font-semibold text-[15px]">SOOP 채팅 신청</h2>
        <span role="status" className="inline-flex items-center gap-1.5 rounded-full border border-current px-2 py-0.5 text-xs font-medium">
          <span aria-hidden className={`size-2 rounded-full ${live && !state.busy ? "bg-emerald-500" : "bg-current opacity-50"}`} />{label}
        </span>
      </div>
      {state.channelId && <p className="break-all">연결 채널 · {state.channelId}</p>}
      <p><strong>!신청 곡제목</strong>으로 한 곡이 정해지면 승인 없이 재생 대기열에 들어가요. 동명곡은 <strong>!신청 제목 / 가수</strong>로 구분해요.</p>
      <p>투표 중에는 <strong>!투표 1</strong>처럼 후보 번호를 보내세요.</p>
      <p style={{ color: "var(--book-chrome-muted)" }}>재생이나 공연 화면으로 옮겨도 연결이 유지돼요. 이 탭을 닫거나 새로고침하면 다시 연결해야 해요. 치지직 인증은 새 탭에서 진행할 수 있어요.{" "}
        <a className="underline" href="/privacy/soop" target="_blank" rel="noreferrer">SOOP 개인정보 처리 안내</a>
      </p>
      <div aria-live="polite" className="space-y-1 empty:hidden">
        {state.channelId && accepting === false && <p>접수 설정에서 ‘시청자 신청곡 받기’를 켜고 저장해 주세요.{state.enabled && " SOOP 접수도 다시 시작돼요."}</p>}
        {state.notice && <p>{state.notice}</p>}
        {state.lastResult && <p>최근 처리 {state.lastAt && new Date(state.lastAt).toLocaleTimeString("ko-KR")} · {state.lastResult}</p>}
      </div>
      <div className="mt-auto flex flex-wrap items-center gap-2 pt-1">
        {state.channelId && <button className={button} disabled={state.offline || state.busy || (!accepting && !state.enabled)}
          onClick={soopConnection.toggle}>
          {state.enabled ? "SOOP 접수 끄기" : "SOOP 접수 켜기"}
        </button>}
        {activeSession
          ? <button className="px-2 underline min-h-10" onClick={soopConnection.disconnect}>
            {state.channelId ? "SOOP 연결 해제" : "연결 취소"}
          </button>
          : <button className={button} onClick={() => soopConnection.connect(bookId, clientId)}>
            {state.notice ? "SOOP 다시 연결" : "SOOP 연결"}
          </button>}
      </div>
    </section>
  );
}
