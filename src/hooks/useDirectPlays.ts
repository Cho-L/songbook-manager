import { fetchArchive, pref, syncEnabled, uploadPlays } from "../services/performanceArchive";
import { mergePlays } from "../utils/performanceArchive";
import { useMemo, useEffect, useRef, useState } from "react";
import { directKey, type DirectPlay, autoRecordEnabled, historyChanged, readPlays, savePlay } from "../utils/directPerformances";
import { notify } from "../components/ui/feedback";

function initial(bookId: string) {
  return { bookId, local:readPlays(bookId), cloud:[] as DirectPlay[], enabled:syncEnabled(bookId), failed:false, loading:syncEnabled(bookId) };
}

export function useArchive(bookId: string) {
  const [snapshot,setSnapshot] = useState(() => initial(bookId));
  useEffect(() => {
    let request: AbortController | undefined;
    async function refresh() {
      request?.abort();
      const controller = new AbortController();
      request = controller;
      const next = initial(bookId);
      if (!next.enabled) { setSnapshot(next); return; }
      setSnapshot(prev => ({...next,cloud:prev.bookId === bookId ? prev.cloud : []}));
      try {
        next.cloud = await fetchArchive(bookId,AbortSignal.any([controller.signal,AbortSignal.timeout(15000)]));
      } catch { next.failed = true; }
      if (!controller.signal.aborted) setSnapshot({...next,loading:false});
    }
    function storage(e:StorageEvent) {
      if (!e.key || e.key === directKey(bookId) || e.key === pref(bookId)) void refresh();
    }
    const timer = window.setTimeout(refresh,0);
    window.addEventListener(historyChanged,refresh);
    window.addEventListener("storage",storage);
    window.addEventListener("focus",refresh);
    return () => {
      request?.abort();
      clearTimeout(timer);
      window.removeEventListener(historyChanged,refresh);
      window.removeEventListener("storage",storage);
      window.removeEventListener("focus",refresh);
    };
  }, [bookId]);
  return useMemo(() => {
    const data = snapshot.bookId === bookId ? snapshot : initial(bookId);
    return {...data,plays:mergePlays(data.local,data.cloud)};
  },[snapshot,bookId]);
}

export function useDirectPlays(bookId:string) {
  return useArchive(bookId).plays;
}

function recordDirect(bookId: string, songId: string, automatic: boolean) {
  if (automatic && !autoRecordEnabled(bookId)) return;
  try {
    const time = Date.now();
    const added = savePlay(bookId, songId, time);
    if (added && syncEnabled(bookId)) {
      void uploadPlays(bookId,[{songId,time}]).catch(() =>
        notify("기기에 기록했어요. 공연 통계에서 계정 저장을 다시 시도하세요.", "info"));
    }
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
