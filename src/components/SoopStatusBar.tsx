import { IntakeContext, useChatIntake } from "../hooks/useChatIntake";
import { chatIntake } from "../utils/chatIntake";
import { useSyncExternalStore, type ReactNode } from "react";
import { useLocation } from "react-router-dom";
import { soopConnection } from "../services/soopConnection";

const button = "shrink-0 rounded-md border border-white/40 px-2.5 min-h-8 font-medium";

/** 신청곡 관리 밖에서도 SOOP 접수 상태를 보여준다. 노래 중에 끊겨도 화면을 옮기지 않고 다시 연결할 수 있다. */
export function SoopStatusBar({ children }: { children?: ReactNode }) {
  const { pathname } = useLocation();
  const { book, clientId, state } = useSyncExternalStore(soopConnection.subscribe, soopConnection.get);
  const lost = !state.channelId && !state.busy;
  const visible = !!book && (!lost || state.notice) && pathname.replace(/\/$/, "") !== `/books/${book}/requests`;
  const activeBook = visible && state.channelId ? book : undefined;
  const accepting = useChatIntake(activeBook);
  const summary = state.offline ? "오프라인" : state.checking ? "연결 확인 중" : state.busy ? "처리 중"
    : lost ? "재연결 필요" : chatIntake(accepting, state.enabled);
  const live = summary === "접수 중";
  const label = `SOOP ${summary}${lost && state.notice ? " · " + state.notice : ""}`;
  return (
    <IntakeContext.Provider value={activeBook ? { book, accepting } : null}>
      {visible && <div className="flex min-h-10 items-center gap-2 bg-[#14161F] px-4 py-1 text-xs leading-snug text-[#F2F0EA]" data-testid="soop-status">
        <span aria-hidden className={`size-2 shrink-0 rounded-full ${live ? "bg-emerald-500" : lost ? "bg-red-500" : "bg-amber-400"}`} />
        <span role="status" className="min-w-0">{label}{live && state.lastResult && <> · {state.lastAt && new Date(state.lastAt).toLocaleTimeString("ko-KR")} {state.lastResult}</>}</span>
        {lost && <span className="ml-auto flex shrink-0 gap-2">
          <button type="button" className={button} onClick={() => soopConnection.connect(book, clientId)}>다시 연결</button>
          <button type="button" className={button} onClick={soopConnection.clear}>닫기</button>
        </span>}
        {state.channelId && accepting && !state.enabled && !state.busy && !state.checking &&
          <button type="button" className={`${button} ml-auto`} onClick={soopConnection.toggle}>접수 켜기</button>}
      </div>}
      {children}
    </IntakeContext.Provider>
  );
}
