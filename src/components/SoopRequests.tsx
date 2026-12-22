import { useEffect, useRef, useState } from "react";
import { soopApi, startSoop, type SoopState } from "../services/soopSession";

export function SoopRequests({ onStatus, bookId, accepting, onQueued }: { onStatus: (label: string) => void; bookId: string; accepting: boolean; onQueued: () => void }) {
  const [clientId, setClientId] = useState("");
  const [state, setState] = useState<SoopState>({});
  const session = useRef<ReturnType<typeof startSoop>>(undefined);
  const activeSession = Boolean(state.channelId || state.busy);
  useEffect(() => {
    let active = true;
    void soopApi(bookId, "config").then((result) => {
      if (active && result.clientId) setClientId(result.clientId);
    }).catch(() => {});
    return () => {
      active = false;
      session.current?.close();
    };
  }, [bookId]);

  const summary = !clientId ? "" : state.checking ? "연결 확인 중" : state.busy ? "처리 중" : !state.channelId ?
    (state.notice ? "재연결 필요" : "미연결") : accepting && state.enabled ? "접수 중" : "연결 · 꺼짐";
  useEffect(() => { onStatus(summary); }, [onStatus, summary]);
  if (!clientId) return null;
  const button = "rounded-lg border border-current px-3 min-h-10 font-medium disabled:opacity-50";
  const live = state.channelId && accepting && state.enabled;
  const label = state.checking ? "연결 확인 중" : state.busy ? (state.channelId ? "처리 중" : "연결 중")
    : !state.channelId ? (state.notice ? "재연결 필요" : "미연결")
    : !accepting ? "전체 접수 꺼짐" : live ? "채팅 접수 중" : "연결됨 · 접수 꺼짐";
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
      <p><strong>!신청 곡제목</strong>으로 한 곡이 정해지면 승인 없이 재생 대기열에 들어가요. 재생은 직접 시작해요.</p>
      <p>투표 중에는 <strong>!투표 1</strong>처럼 후보 번호를 보내세요.</p>
      <p style={{ color: "var(--book-chrome-muted)" }}>접수 중에는 이 탭을 열어 두세요. 이 페이지를 벗어나거나 새로고침하면 다시 연결해야 해요.{" "}
        <a className="underline" href="/privacy/soop" target="_blank" rel="noreferrer">SOOP 개인정보 처리 안내</a>
      </p>
      <div aria-live="polite" className="space-y-1 empty:hidden">
        {state.channelId && !accepting && <p>접수 설정에서 ‘시청자 신청곡 받기’를 켜고 저장해 주세요.{state.enabled && " SOOP 접수도 다시 시작돼요."}</p>}
        {state.notice && <p>{state.channelId && "최근 채팅 · "}{state.notice}</p>}
      </div>
      <div className="mt-auto flex flex-wrap items-center gap-2 pt-1">
        {state.channelId && <button className={button} disabled={state.busy || (!accepting && !state.enabled)}
          onClick={() => void session.current?.toggle()}>
          {state.enabled ? "SOOP 접수 끄기" : "SOOP 접수 켜기"}
        </button>}
        {activeSession
          ? <button className="px-2 underline min-h-10" onClick={() => session.current?.close()}>
            {state.channelId ? "SOOP 연결 해제" : "연결 취소"}
          </button>
          : <button className={button} onClick={() => { session.current = startSoop(bookId, clientId, setState, onQueued); }}>
            {state.notice ? "SOOP 다시 연결" : "SOOP 연결"}
          </button>}
      </div>
    </section>
  );
}
