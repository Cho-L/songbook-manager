import { useEffect, useMemo, useRef, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { useAuth } from "../hooks/useAuth";
import { getBroadcastQueue, getPublicRequestClient } from "../services/songRequestRepository";
import { type PublicQueue } from "../utils/songRequest";
import { QueueOverlayView } from "../components/overlay/QueueOverlayView";
import { useOverlayConfig } from "../hooks/useOverlayConfig";
import { nextPollDelay, parseQueueOverlay } from "../utils/queueOverlay";

const DEFAULT_POLL_MS = 4000;
const QUEUE_TIMEOUT_MS = 8000;

/**
 * OBS 브라우저 소스용 "신청곡 대기열" 오버레이 (/overlay/queue?book=<노래책 id>).
 * 공개 주소는 익명 목록만 읽는다. 본인 세션에서만 RLS로 보호된 목록을 읽는다.
 * 갱신: 4초마다 조회 + 관리자 화면이 같은 브라우저에서 열려 있으면 변경 즉시 알림(BroadcastChannel).
 * 연결이 끊기면 마지막 목록을 유지하고 재시도 간격을 늘리며, 돌아오면(온라인/탭 활성화) 즉시 다시 동기화한다.
 */
export function QueueOverlayPage() {
  const [params] = useSearchParams();
  const book = params.get("book");
  const { profile } = useAuth();
  const owner = !!book && profile?.id === book;
  return <BookQueueOverlay key={book + ":" + owner} owner={owner} book={book} params={params} />;
}

function BookQueueOverlay({ owner, book, params }: { owner: boolean; book: string | null; params: URLSearchParams }) {
  const urlSettings = useMemo(() => parseQueueOverlay(params), [params]);
  // cfg=1 (Overlay Studio 주소): 저장된 설정을 불러와 쓴다. 못 불러오는 동안/저장된 게 없으면 URL 설정(없으면 기본값)으로 보여준다.
  // cfg 가 없는 옛 주소는 예전과 똑같이 URL 만 쓰고, 설정 요청을 아예 하지 않는다.
  const useSaved = params.get("cfg") === "1";
  const saved = useOverlayConfig("queue", book, useSaved);
  const settings = saved.config ? saved.config.queue : urlSettings;
  const box = useSaved ? (saved.config ? saved.config.box : undefined) : undefined;
  const named = owner && settings.req && urlSettings.req && (!useSaved || !!saved.config);
  const client = useMemo(() => getPublicRequestClient(), []);
  const [queue, setQueue] = useState<PublicQueue | null>(null);
  const [stale, setStale] = useState(false);
  const okAtRef = useRef(0);
  // pm= 조회 주기(ms, 500~60000): 기본 4초. 점검/테스트용 숨은 옵션
  const pmRaw = Number(params.get("pm"));
  const pollMs = Number.isFinite(pmRaw) && pmRaw >= 500 ? Math.min(60000, Math.round(pmRaw)) : DEFAULT_POLL_MS;
  const staleMs = pollMs * 5;

  useEffect(() => {
    const html = document.documentElement;
    const body = document.body;
    const prev = [html.style.background, body.style.background, html.style.overflow, body.style.overflow];
    html.style.background = "transparent";
    body.style.background = "transparent";
    html.style.overflow = "hidden";
    body.style.overflow = "hidden";
    return () => {
      [html.style.background, body.style.background, html.style.overflow, body.style.overflow] = prev;
    };
  }, []);

  useEffect(() => {
    if (!book) return; // 잘못된 id 는 서버가 거절한다 (연결 확인 중 표시)
    let stopped = false;
    let timer = 0;
    let failures = 0;
    let active: AbortController | undefined;
    let deadline = 0;
    const schedule = () => {
      window.clearTimeout(timer);
      if (!stopped) timer = window.setTimeout(() => void load(), nextPollDelay(failures, pollMs));
    };
    const load = async () => {
      if (active || stopped) return;
      window.clearTimeout(timer);
      const request = new AbortController();
      active = request;
      deadline = window.setTimeout(() => request.abort(), QUEUE_TIMEOUT_MS);
      try {
        const q = named
          ? { accepting: false, pendingCount: 0, queue: await getBroadcastQueue(book, request.signal) }
          : await client.getQueue(book, request.signal);
        if (stopped) return;
        failures = 0;
        okAtRef.current = Date.now();
        setQueue(q);
        setStale(false);
      } catch {
        if (stopped) return;
        if (named) setQueue(null);
        failures += 1;
        const overdue = okAtRef.current ? Date.now() - okAtRef.current > staleMs : failures >= 3;
        if (request.signal.aborted || overdue) setStale(true);
      } finally {
        window.clearTimeout(deadline);
        active = undefined;
        schedule();
      }
    };
    void load();
    const wake = () => {
      if (document.visibilityState === "visible") {
        failures = 0;
        void load();
      }
    };
    document.addEventListener("visibilitychange", wake);
    window.addEventListener("online", wake);
    let bc: BroadcastChannel | null = null;
    try {
      bc = new BroadcastChannel("songbook-request-queue");
      bc.onmessage = (e) => {
        if (e.data === book) void load();
      };
    } catch {
      /* BroadcastChannel 미지원: 주기 조회만 사용 */
    }
    return () => {
      stopped = true;
      window.clearTimeout(deadline);
      active?.abort();
      window.clearTimeout(timer);
      document.removeEventListener("visibilitychange", wake);
      window.removeEventListener("online", wake);
      bc?.close();
    };
  }, [book, client, pollMs, staleMs, named]);

  return (
    <div style={{ position: "fixed", inset: 0, background: "transparent" }}>
      {!book ? <div style={{ padding: 12, color: "#fff", textShadow: "0 1px 3px rgba(0,0,0,.7)" }}>주소에 book= 이 없어요</div> : <QueueOverlayView queue={queue} settings={{ ...settings, req: named }} box={box} stale={stale} />}
    </div>
  );
}
