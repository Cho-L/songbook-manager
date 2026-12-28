import { useEffect, useState } from "react";
import { getPublicRequestClient } from "../services/songRequestRepository";
import type { ViewerQueueState } from "../services/songRequestRepository";

// undefined while checking, null after a failed check. Never show another book's state.
export function useBookQueue(bookId?: string, includePoll = false) {
  const [snapshot, setSnapshot] = useState<{ bookId: string; queue: ViewerQueueState | null }>();
  useEffect(() => {
    if (!bookId) return;
    const client = getPublicRequestClient();
    let current: AbortController | undefined;
    async function refresh(id: string) {
      if (document.hidden || current) return;
      const controller = new AbortController();
      current = controller;
      const timeout = window.setTimeout(() => controller.abort(), 8000);
      try {
        const queue = await client.getQueue(id, controller.signal, includePoll);
        if (current === controller) setSnapshot({ bookId: id, queue });
      } catch {
        if (current === controller) setSnapshot({ bookId: id, queue: null });
      } finally {
        clearTimeout(timeout);
        if (current === controller) current = undefined;
      }
    }
    const check = () => void refresh(bookId);
    check();
    const timer = window.setInterval(check, 15000);
    document.addEventListener("visibilitychange", check);
    return () => {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", check);
      current?.abort();
      current = undefined;
    };
  }, [bookId, includePoll]);
  return snapshot && snapshot.bookId === bookId ? snapshot.queue : undefined;
}
