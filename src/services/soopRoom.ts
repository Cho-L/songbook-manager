import { connectSoopChat } from "./soopChat";

// This lives only in the isolated SDK frame. Never persist or return the token.
export function watchSoopRoom(port: MessagePort, clientId: string, token: string, connect = connectSoopChat) {
  let channel = "";
  let room: Awaited<ReturnType<typeof connectSoopChat>> | undefined;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let stable: ReturnType<typeof setTimeout> | undefined;
  let generation = 0;
  let errors = 0;
  let stopped = false;
  function stop(notify: boolean) {
    if (stopped) return;
    stopped = true;
    token = "";
    clearTimeout(timer);
    clearTimeout(stable);
    room?.close();
    if (notify) port.postMessage({ type:"closed" });
  }
  async function join() {
    const id = ++generation;
    const current = () => !stopped && id === generation;
    try {
      const next = await connect(clientId, token, request => {
        if (current() && room) port.postMessage({ type:"request", request });
      }, retryable => {
        if (!current()) return;
        // Explicit room closure, QUIT and authentication/setup failures are terminal.
        if (!retryable || !room || ++errors > 2) return stop(true);
        generation++;
        clearTimeout(stable);
        room = undefined;
        port.postMessage({ type:"recovering" });
        timer = setTimeout(join, errors * 3000);
      });
      if (!current() || (channel && next.channelId !== channel)) {
        next.close();
        if (current()) stop(true);
        return;
      }
      room = next;
      port.postMessage({ type:channel ? "restored" : "ready", channelId:next.channelId });
      channel = next.channelId;
      stable = setTimeout(() => { errors = 0; },60000);
    } catch { if (current()) stop(true); }
  }
  port.onmessage = () => stop(false);
  void join();
}
