import { isValidLiveKey, LIVE_KEY_PREFIX, liveChannelName, type LiveTarget } from "./liveBroadcast";
import { acquireLink } from "./liveRealtimeLink";

const PING_MS = 10000;
export const LYRICS_RECEIVER_FRESH_MS = 25000;

export function readExistingLiveKey(bookId: string): string | null {
  try {
    const key = localStorage.getItem(LIVE_KEY_PREFIX + bookId);
    return isValidLiveKey(key) ? key : null;
  } catch {
    return null;
  }
}

function localPresenceChannel(target: LiveTarget): BroadcastChannel | null {
  try {
    return new BroadcastChannel(`${liveChannelName(target)}:receiver`);
  } catch {
    return null;
  }
}

/** Heartbeat from an open lyrics browser source. It never carries settings or song state. */
export function announceLyricsReceiver(target: LiveTarget): () => void {
  const local = localPresenceChannel(target);
  const remote = acquireLink(liveChannelName(target));
  const message = { type: "lyrics-receiver-presence", bookId: target.bookId };

  const pingRemote = () => {
    // Do not replace other messages waiting to send on the shared channel.
    if (remote?.link.status === "connected") remote.link.send(message);
  };
  const pulse = () => {
    local?.postMessage(message);
    pingRemote();
  };
  const offStatus = remote?.link.onStatus((status) => {
    if (status === "connected") pingRemote();
  });
  local?.postMessage(message);
  const interval = window.setInterval(pulse, PING_MS);
  return () => {
    window.clearInterval(interval);
    local?.close();
    offStatus?.();
    remote?.release();
  };
}

export function watchLyricsReceivers(target: LiveTarget, onResponse: () => void): () => void {
  const local = localPresenceChannel(target);
  const remote = acquireLink(liveChannelName(target));
  const receive = (data: unknown) => {
    if (!data || typeof data !== "object") return;
    const message = data as { type?: unknown; bookId?: unknown };
    if (message.type === "lyrics-receiver-presence" && message.bookId === target.bookId) onResponse();
  };
  if (local) local.onmessage = (event) => receive(event.data);
  const offMessage = remote?.link.onMessage(receive);
  return () => {
    local?.close();
    offMessage?.();
    remote?.release();
  };
}
