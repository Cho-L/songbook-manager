import { useEffect, useState } from "react";
import { CONFIG_CHANGED_CHANNEL, fetchPublicOverlayConfig } from "../services/overlayConfigRepository";
import type { OverlayKind, StudioConfig } from "../utils/overlayStudio";

export const CONFIG_POLL_MS = 15000;
const CONFIG_TIMEOUT_MS = 8000;
const UNLOADED = { config: null, loaded: false };

type Snapshot = {
  book: string;
  kind: OverlayKind;
  rev: number;
  config: StudioConfig | null;
  loaded: true;
};

/** Keep the last successful settings for the same source during connectivity failures. */
export function useOverlayConfig(kind: OverlayKind, book: string | null, enabled: boolean, pollMs = CONFIG_POLL_MS): { config: StudioConfig | null; loaded: boolean } {
  const [state, setState] = useState<Snapshot | null>(null);

  useEffect(() => {
    if (!enabled || !book) return;
    let stopped = false;
    let active: AbortController | undefined;
    let deadline = 0;
    let refreshPending = false;

    const load = async () => {
      if (active || stopped) return;
      const request = new AbortController();
      active = request;
      deadline = window.setTimeout(() => request.abort(), CONFIG_TIMEOUT_MS);
      try {
        const { config, rev } = await fetchPublicOverlayConfig(book, kind, request.signal);
        if (stopped || request.signal.aborted) return;
        setState((prev) => {
          const sameSource = prev?.book === book && prev.kind === kind;
          if (sameSource && prev.rev === rev &&
            (rev > 0 || JSON.stringify(prev.config) === JSON.stringify(config))) return prev;
          return { book, kind, config, rev, loaded: true };
        });
      } catch {
        // Use the last good setting for this source; the next poll will retry.
      } finally {
        window.clearTimeout(deadline);
        active = undefined;
        if (refreshPending && !stopped) {
          refreshPending = false;
          void load();
        }
      }
    };
    const refresh = () => {
      if (active) refreshPending = true;
      else void load();
    };
    const wake = () => {
      if (document.visibilityState === "visible") refresh();
    };

    void load();
    const id = window.setInterval(() => {
      if (document.visibilityState === "visible") void load();
    }, pollMs);
    document.addEventListener("visibilitychange", wake);
    window.addEventListener("online", wake);
    let bc: BroadcastChannel | null = null;
    try {
      bc = new BroadcastChannel(CONFIG_CHANGED_CHANNEL);
      bc.onmessage = (e) => {
        if (e.data?.book === book && e.data?.kind === kind) refresh();
      };
    } catch {
      /* 주기 확인만 사용 */
    }
    return () => {
      stopped = true;
      window.clearTimeout(deadline);
      active?.abort();
      window.clearInterval(id);
      document.removeEventListener("visibilitychange", wake);
      window.removeEventListener("online", wake);
      bc?.close();
    };
  }, [kind, book, enabled, pollMs]);

  return enabled && state?.book === book && state.kind === kind ? state : UNLOADED;
}
