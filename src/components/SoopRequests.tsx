import { useEffect, useRef, useState } from "react";
import { soopApi, startSoop, type SoopState } from "../services/soopSession";

export function SoopRequests({ bookId, accepting }: { bookId: string; accepting: boolean }) {
  const [clientId, setClientId] = useState("");
  const [state, setState] = useState<SoopState>({});
  const session = useRef<ReturnType<typeof startSoop>>(undefined);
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

  if (!clientId) return null;
  const button = "rounded-lg border border-current px-3 min-h-10 font-medium disabled:opacity-50";
  return (
    <section aria-label="SOOP 채팅 신청" className="mb-4 rounded-xl border p-4 text-[13px]"
      style={{ backgroundColor: "var(--book-chrome-surface)", borderColor: "var(--book-chrome-border)" }}>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="font-semibold text-[15px]">SOOP 채팅 신청</h2>
          <p className="mt-1">본인 방송에서 <strong>!신청 곡제목</strong>을 받으려면 이 탭을 열어 두세요.</p>
        </div>
        <div className="flex gap-2">
          {state.channelId && <button className={button} disabled={state.busy || (!accepting && !state.enabled)}
            onClick={() => void session.current?.toggle()}>
            {state.enabled ? "SOOP 접수 끄기" : "SOOP 접수 켜기"}
          </button>}
          {state.channelId || state.busy
            ? <button className="px-2 underline" onClick={() => session.current?.close()}>
              {state.channelId ? "SOOP 연결 해제" : "연결 취소"}
            </button>
            : <button className={button} onClick={() => { session.current = startSoop(bookId, clientId, setState); }}>
              SOOP 연결
            </button>}
        </div>
      </div>
      <div aria-live="polite" className="mt-2">
        {state.channelId && <p>{state.channelId} · {!accepting ? "전체 접수 꺼짐" : state.enabled ? "채팅 접수 중" : "채팅 접수 꺼짐"}</p>}
        {state.channelId && !accepting && <p>아래에서 ‘시청자 신청곡 받기’를 켜고 저장해 주세요.</p>}
        {state.notice && <p>{state.notice}</p>}
      </div>
    </section>
  );
}
