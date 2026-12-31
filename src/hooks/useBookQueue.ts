import { useEffect, useMemo, useState } from "react";
import { getPublicRequestClient } from "../services/songRequestRepository";
import type { ViewerQueueState } from "../services/songRequestRepository";

// undefined while checking, null after a failed check. Never show another book's state.
export function useBookQueue(bookId?: string, includePoll = false) {
  // A reconnect to the same book must not reuse a previous "open" result.
  const source = useMemo(() => ({ bookId, includePoll }), [bookId, includePoll]);
  const [snapshot, setSnapshot] = useState<{ source: typeof source; queue: ViewerQueueState | null }>();
  useEffect(() => {
    if (!bookId) return;
    const client = getPublicRequestClient();
    let current: AbortController | undefined;
    function offline() {
      current?.abort();
      current = undefined;
      setSnapshot({ source, queue: null });
    }
    async function refresh(id: string) {
      if (!navigator.onLine) return offline();
      if (document.hidden || current) return;
      const controller = new AbortController();
      current = controller;
      const timeout = window.setTimeout(() => controller.abort(), 8000);
      try {
        const queue = await client.getQueue(id, controller.signal, includePoll);
        if (current === controller) setSnapshot({ source, queue });
      } catch {
        if (current === controller) setSnapshot({ source, queue: null });
      } finally {
        clearTimeout(timeout);
        if (current === controller) current = undefined;
      }
    }
    const check = () => void refresh(bookId);
    check();
    const timer = window.setInterval(check, 15000);
    window.addEventListener("offline", offline);
    window.addEventListener("online", check);
    window.addEventListener("focus", check);
    document.addEventListener("visibilitychange", check);
    return () => {
      clearInterval(timer);
      window.removeEventListener("offline", offline);
      window.removeEventListener("online", check);
      window.removeEventListener("focus", check);
      document.removeEventListener("visibilitychange", check);
      current?.abort();
      current = undefined;
    };
  }, [bookId, includePoll, source]);
  return snapshot && snapshot.source === source ? snapshot.queue : undefined;
}
