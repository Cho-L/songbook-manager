import { useEffect, useRef, useState } from "react";
import { autoRecordEnabled, historyChanged, readPlays, savePlay } from "../utils/directPerformances";
import { notify } from "../components/ui/feedback";

export function useDirectPlays(bookId: string) {
  const [snapshot, setSnapshot] = useState(() => ({bookId, plays:readPlays(bookId)}));
  useEffect(() => {
    function refresh() { setSnapshot({bookId, plays:readPlays(bookId)}); }
    const timer = window.setTimeout(refresh, 0);
    window.addEventListener(historyChanged, refresh);
    window.addEventListener("storage", refresh);
    return () => {
      clearTimeout(timer);
      window.removeEventListener(historyChanged, refresh);
      window.removeEventListener("storage", refresh);
    };
  }, [bookId]);
  return snapshot.bookId === bookId ? snapshot.plays : [];
}

function recordDirect(bookId: string, songId: string, automatic: boolean) {
  if (automatic && !autoRecordEnabled(bookId)) return;
  try {
    const added = savePlay(bookId, songId);
    if (added) { notify("공연 기록에 추가했어요."); return true; }
    else if (!automatic) notify("1분 이내에 이미 기록한 곡이에요.", "info");
  } catch { notify("이 브라우저에 공연 기록을 저장할 수 없어요.", "error"); }
}

// Manual completion during an active MR takes precedence over the subsequent end event.
export function usePerformanceRecorder(bookId: string | undefined, songId: string | undefined, playerId: string) {
  const manual = useRef(false);
  useEffect(() => { manual.current = false; }, [bookId, songId, playerId]);
  return {
    mark() {
      if (bookId && songId && recordDirect(bookId, songId, false)) manual.current = true;
    },
    ended(covered: boolean) {
      if (!manual.current && covered && bookId && songId) recordDirect(bookId, songId, true);
      manual.current = false;
    },
  };
}
