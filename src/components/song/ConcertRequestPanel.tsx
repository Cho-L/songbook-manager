import { useEffect, useState, useSyncExternalStore } from "react";
import { Link } from "react-router-dom";
import { ExternalLink, ListMusic } from "lucide-react";
import { getBroadcastQueue } from "../../services/songRequestRepository";
import { nextPollDelay } from "../../utils/queueOverlay";
import type { BroadcastQueueItem } from "../../utils/songRequest";

const POLL_MS = 5000;
const TIMEOUT_MS = 8000;

interface Props {
  bookId: string;
  scheduledId?: string;
  locked: boolean;
  canSchedule: (item: BroadcastQueueItem) => boolean;
  onSchedule: (item: BroadcastQueueItem) => void;
}

// Match the lg:block breakpoint. Unmount hidden mobile lists to abort reads
// and avoid offering stale requests when the panel is reopened.
const desktopQuery = "(min-width: 64rem)";
function subscribeWidth(refresh: () => void) {
  const desktop = window.matchMedia(desktopQuery);
  desktop.addEventListener("change", refresh);
  return () => desktop.removeEventListener("change", refresh);
}

export function ConcertRequestPanel({ expanded, ...props }: Props & { expanded: boolean }) {
  const desktop = useSyncExternalStore(subscribeWidth, () => window.matchMedia(desktopQuery).matches);
  return desktop || expanded ? <RequestList {...props} /> : null;
}

function RequestList({ bookId, scheduledId, locked, canSchedule, onSchedule }: Props) {
  const [queue, setQueue] = useState<BroadcastQueueItem[] | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let stopped = false;
    let failures = 0;
    let nextPoll: number | undefined;
    let deadline: number | undefined;
    let active: AbortController | undefined;

    function canPoll() {
      return !stopped && document.visibilityState === "visible";
    }

    async function load() {
      window.clearTimeout(nextPoll);
      if (active || !canPoll()) return;
      const request = new AbortController();
      active = request;
      deadline = window.setTimeout(() => request.abort(), TIMEOUT_MS);
      try {
        const latest = await getBroadcastQueue(bookId, request.signal);
        if (stopped || request.signal.aborted) return;
        failures = 0;
        setQueue(latest);
        setFailed(false);
      } catch {
        if (stopped) return;
        failures += 1;
        setFailed(true);
      } finally {
        window.clearTimeout(deadline);
        active = undefined;
        if (canPoll()) nextPoll = window.setTimeout(() => void load(), nextPollDelay(failures, POLL_MS));
      }
    }

    const refresh = () => { void load(); };
    let changes: BroadcastChannel | undefined;
    try {
      changes = new BroadcastChannel("songbook-request-queue");
      changes.onmessage = (event) => { if (event.data === bookId) refresh(); };
    } catch {
      // Periodic reads still work when BroadcastChannel is unavailable.
    }
    document.addEventListener("visibilitychange", refresh);
    window.addEventListener("online", refresh);
    refresh();

    return () => {
      stopped = true;
      window.clearTimeout(nextPoll);
      window.clearTimeout(deadline);
      active?.abort();
      changes?.close();
      document.removeEventListener("visibilitychange", refresh);
      window.removeEventListener("online", refresh);
    };
  }, [bookId]);

  const approved = queue?.filter((song) => song.status === "approved") ?? [];

  return (
    <section className="rounded-2xl border p-3.5" aria-labelledby="concert-requests"
      style={{ backgroundColor: "var(--book-chrome-surface)", borderColor: "var(--book-chrome-border)", color: "var(--book-chrome-text)" }}>
      <div className="flex items-center justify-between gap-2">
        <h2 id="concert-requests" className="flex items-center gap-1.5 text-sm font-semibold">
          <ListMusic className="size-4 shrink-0" aria-hidden="true" /> 승인된 신청곡{queue ? ` ${approved.length}곡` : ""}
        </h2>
        <Link to={`/books/${encodeURIComponent(bookId)}/requests`} target="_blank" rel="noopener noreferrer"
          className="inline-flex min-h-9 shrink-0 items-center gap-1 rounded-md px-1 text-xs underline underline-offset-4">
          관리 열기 <ExternalLink className="size-3" aria-hidden="true" /><span className="sr-only"> (새 탭)</span>
        </Link>
      </div>
      <div className="mt-1 text-xs" style={{ color: "var(--book-chrome-muted)" }}>
        {failed ? <p role="status">{queue ? "갱신이 지연돼 마지막으로 확인한 목록을 표시하고 있어요." : "신청곡을 불러오지 못했어요. 다시 확인하고 있어요."}</p>
          : !queue ? <p role="status">신청곡을 불러오는 중…</p>
          : !approved.length ? <p>대기 중인 승인곡이 없어요.</p> : null}
      </div>
      {!!approved.length && (
        <ol className="mt-1 divide-y divide-[var(--book-chrome-border)] overflow-y-auto max-h-48" aria-label="승인된 신청곡 순서">
          {approved.map((item) => (
            <li key={item.id} className="flex items-center gap-2 py-2 text-sm">
              <div className="min-w-0 flex-1">
                <p className="[overflow-wrap:anywhere]">{item.title}</p>
                <p className="truncate text-xs" style={{ color: "var(--book-chrome-muted)" }}>{item.requesterName}</p>
              </div>
              {canSchedule(item) && (
                <button type="button" disabled={locked || failed || item.id === scheduledId}
                  onClick={() => onSchedule(item)} aria-label={`${item.title} 다음에 부르기`}
                  className="min-h-9 shrink-0 rounded-lg border px-2 text-xs font-medium disabled:opacity-55"
                  style={{ borderColor: "var(--book-chrome-border)", backgroundColor: "var(--book-chrome-surface)" }}>
                  {item.id === scheduledId ? "예약됨" : "다음에 부르기"}
                </button>
              )}
            </li>
          ))}
        </ol>
      )}
    </section>
  );
}
