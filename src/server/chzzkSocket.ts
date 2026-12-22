import { ChzzkApiError, type ChzzkProbeSocket } from "./chzzkApi";

type Listener = (data: unknown) => void;
type WorkerSocket = WebSocket & { accept(): void };

// CHZZK uses Socket.IO 2 over Engine.IO 3. Only the default namespace's
// text events and client-initiated heartbeat are needed for read-only chat.
export async function openChzzkSocket(session: URL, transport: typeof fetch = fetch): Promise<ChzzkProbeSocket> {
  const endpoint = new URL("/socket.io/", session);
  endpoint.search = session.search;
  endpoint.searchParams.set("EIO", "3");
  endpoint.searchParams.set("transport", "websocket");
  const res = await transport(endpoint, {
    headers: { Upgrade: "websocket" }, redirect: "error", signal: AbortSignal.timeout(8000),
  }) as Response & { webSocket?: WorkerSocket };
  const ws = res.webSocket;
  if (!ws || res.status !== 101) throw new ChzzkApiError("socket", 502);

  const listeners = new Map<string, Set<Listener>>();
  let timer: ReturnType<typeof setTimeout> | undefined;
  let closed = false;
  let interval = 0;
  let timeout = 0;
  function emit(event: string, value: unknown) {
    for (const listener of [...(listeners.get(event) ?? [])]) listener(value);
  }
  function close() {
    if (closed) return;
    closed = true;
    clearTimeout(timer);
    emit("disconnect", null);
    listeners.clear();
    try { ws!.close(1000); } catch { /* peer already closed */ }
  }
  function ping() {
    try {
      ws!.send("2");
      timer = setTimeout(close, timeout);
    } catch {
      close();
    }
  }
  ws.addEventListener("close", close);
  ws.addEventListener("error", close);
  ws.addEventListener("message", ({ data }) => {
    if (closed || typeof data !== "string") return;
    try {
      if (data.startsWith("0")) {
        const hello = JSON.parse(data.slice(1));
        interval = hello.pingInterval;
        timeout = hello.pingTimeout;
        if (![interval, timeout].every((v) => Number.isSafeInteger(v) && v > 0 && v <= 300_000)) return close();
        clearTimeout(timer);
        timer = setTimeout(ping, interval);
      } else if (data === "3" && interval) {
        clearTimeout(timer);
        timer = setTimeout(ping, interval);
      } else if (data.startsWith("42")) {
        const [event, payload] = JSON.parse(data.slice(2));
        if (event === "CHAT" || event === "SYSTEM") emit(event, payload);
      } else if (data === "1" || data === "41" || data.startsWith("44")) {
        close();
      }
    } catch {
      close();
    }
  });
  ws.accept();
  return {
    on(event, listener) {
      if (!listeners.has(event)) listeners.set(event, new Set());
      listeners.get(event)!.add(listener);
    },
    removeListener(event, listener) { listeners.get(event)?.delete(listener); },
    close,
  };
}
