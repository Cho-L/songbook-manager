import { useEffect, useState } from "react";
import { useAuth } from "../../hooks/useAuth";
import { broadcastRepository } from "../../services/broadcastRepository";
import { LIVE_KEY_PREFIX } from "../../utils/liveBroadcast";
import { LYRICS_RECEIVER_FRESH_MS, readExistingLiveKey, watchLyricsReceivers } from "../../utils/lyricsReceiverPresence";

type Status = "checking" | "missing-key" | "recent" | "no-response";
const LABEL: Record<Status, string> = {
  checking: "응답 확인 중",
  "missing-key": "방송 키 확인 필요",
  recent: "최근 응답 확인",
  "no-response": "최근 응답 없음",
};

export function LyricsReceiverStatus({ bookId, compact = false }: { bookId: string; compact?: boolean }) {
  const { profile, loading } = useAuth();
  const isOwner = profile?.id === bookId;
  const [status, setStatus] = useState<Status>("checking");

  useEffect(() => {
    if (loading) return;
    const request = new AbortController();
    const deadline = window.setTimeout(() => request.abort(), 5000);
    let gone = false;
    let currentKey: string | null | undefined;
    let expiry: number | undefined;
    let stopWatching: (() => void) | undefined;

    function watch(key: string | null) {
      if (gone || currentKey === key) return;
      currentKey = key;
      stopWatching?.();
      stopWatching = undefined;
      window.clearTimeout(expiry);
      setStatus(key ? "checking" : "missing-key");
      if (!key) return;

      const expire = () => {
        window.clearTimeout(expiry);
        expiry = window.setTimeout(() => setStatus("no-response"), LYRICS_RECEIVER_FRESH_MS);
      };
      stopWatching = watchLyricsReceivers({ bookId, key }, () => {
        setStatus("recent");
        expire();
      });
      expire();
    }

    void (async () => {
      const key = isOwner ? await broadcastRepository.getLiveKey(bookId, request.signal).catch(() => null) : null;
      window.clearTimeout(deadline);
      if (currentKey === undefined) watch(key ?? readExistingLiveKey(bookId));
    })();
    const storageChanged = (event: StorageEvent) => {
      if (event.key === LIVE_KEY_PREFIX + bookId || event.key === null) watch(readExistingLiveKey(bookId));
    };
    window.addEventListener("storage", storageChanged);

    return () => {
      gone = true;
      request.abort();
      window.clearTimeout(deadline);
      window.clearTimeout(expiry);
      stopWatching?.();
      window.removeEventListener("storage", storageChanged);
    };
  }, [bookId, isOwner, loading]);

  return (
    <div className={compact ? "mb-2" : "mb-3 rounded-xl border border-white/10 bg-white/5 px-3 py-2.5"}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-sm font-medium">{compact ? "가사 소스" : "가사 오버레이 수신기"}</h3>
        <span role="status" className={`rounded-full px-2 py-1 text-xs ${status === "recent" ? "bg-emerald-400/10 text-emerald-200" : "bg-white/5 text-[#c5b7d6]"}`}>
          {LABEL[status]}
        </span>
      </div>
      <p className="mt-1.5 text-xs leading-relaxed text-[#c5b7d6]">
        {compact ? "실제 송출 여부는 OBS에서 확인하세요." : "같은 노래책의 가사 소스에서 받은 최근 신호예요. 실제 송출은 OBS에서 확인해 주세요."}
      </p>
    </div>
  );
}
