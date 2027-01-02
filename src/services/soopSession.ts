import frameScript from "./soopFrame.ts?worker&url";
import { supabase } from "./supabaseClient";
import { chatFeedback } from "../utils/chatFeedback";

type Action = "config" | "exchange" | "bind" | "heartbeat" | "enable" | "disable" | "disconnect" | "submit";

export async function soopApi(book: string, action: Action, body: object = {}) {
  return post(book, action, body);
}

async function post(book: string, action: Action, body: object, current = () => true) {
  // Auth can wait on another tab's refresh lock. Never send queued operations
  // after their originating session or generation has ended.
  const signal = AbortSignal.timeout(15000);
  const auth = await Promise.race([
    supabase?.auth.getSession(),
    new Promise<never>((_, reject) => signal.addEventListener("abort", () => reject(signal.reason), { once: true })),
  ]);
  const session = auth?.data.session;
  if (!current() || !session || session.user.id !== book) throw new Error("unavailable");
  const response = await fetch(`/api/soop/${action}?book=${encodeURIComponent(book)}`, {
    method: "POST", redirect: "error", signal, keepalive: action === "disconnect",
    headers: { Authorization: "Bearer " + session.access_token, "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  if (response.status >= 500 || response.status === 429) throw new Error("temporary");
  const result = await response.json();
  if (!response.ok) throw new Error(result?.error === "taken" ? "taken" : "unavailable");
  return result;
}

export interface SoopState {
  channelId?: string;
  busy?: boolean;
  enabled?: boolean;
  checking?: boolean;
  recovering?: boolean;
  offline?: boolean;
  notice?: string;
  lastAt?: number;
  lastResult?: string;
}

export function startSoop(book: string, clientId: string, update: (state: SoopState) => void, onQueued: () => void) {
  const url = new URL("https://openapi.sooplive.com/auth/code");
  url.search = new URLSearchParams({ client_id: clientId, response_type: "code" }).toString();
  const popup = window.open(url.href, "_blank", "popup,width=520,height=720");
  if (!popup) {
    update({ notice: "팝업을 허용한 후 다시 연결해 주세요." });
    return;
  }
  let connectionId = "";
  let stopped = false;
  let lastConfirmed = 0;
  let pendingHeartbeat: { id: string } | undefined;
  let offline = false;
  let failures = 0;
  let retryTimer: ReturnType<typeof setTimeout> | undefined;
  let sdkRecovering = false;
  // A room can reconnect without changing the server-issued connection ID.
  let transportVersion = 0;
  const recoveryNotice = "SOOP 채팅을 다시 연결하고 있어요. 이 동안의 신청은 누락될 수 있어요.";
  const pendingRequests = new Set<string>();
  let latestRequest = 0;
  let enabledAt = 0;
  const current = (id: string) => !stopped && connectionId === id && !state.busy;
  const transient = (error: unknown) => error instanceof TypeError ||
    (error instanceof Error && (error.name === "TimeoutError" || error.message === "temporary"));
  let frame: HTMLIFrameElement | undefined;
  let port: MessagePort | undefined;
  let state: SoopState = { busy: true, notice: "SOOP 창에서 로그인하고 동의해 주세요." };
  const show = (next: SoopState) => {
    if (!stopped) update(state = next);
  };
  const interrupted = "SOOP 연결이 종료됐어요. 방송 상태를 확인하고 다시 연결해 주세요.";
  const disconnect = (id: string) => {
    if (id) void soopApi(book, "disconnect", { connectionId: id }).catch(() => {});
  };
  function close(notice = "") {
    if (stopped) return;
    stopped = true;
    clearTimeout(timeout);
    token = "";
    document.removeEventListener("visibilitychange", resume);
    window.removeEventListener("offline", suspend);
    window.removeEventListener("online", reconnect);
    clearInterval(heartbeat);
    clearTimeout(retryTimer);
    clearInterval(checkPopup);
    window.removeEventListener("message", authorize);
    window.removeEventListener("message", attach);
    window.removeEventListener("pagehide", leaving);
    popup?.close();
    port?.postMessage("close");
    if (port) port.onmessage = null;
    port?.close();
    frame?.remove();
    disconnect(connectionId);
    update({ notice });
  }
  const leaving = () => close();
  const fail = (error?: unknown) => close(error instanceof Error && error.message === "taken"
    ? "다른 노래책에서 사용 중인 SOOP 채널이에요. 기존 연결을 먼저 해제해 주세요." : interrupted);
  const checkPopup = window.setInterval(() => {
    if (popup.closed) close("SOOP 로그인이 취소됐어요. 다시 연결해 주세요.");
  }, 1000);
  let timeout = window.setTimeout(() => close("연결 시간이 지났어요. 다시 시도해 주세요."), 600000);
  // The bridge releases a room after three minutes without a heartbeat.
  // A suspended tab may receive queued events before its timers run.
  function expired() {
    if (Date.now() - lastConfirmed < 180000) return false;
    close("한동안 연결을 확인할 수 없어 SOOP 연결이 만료됐어요. 다시 연결해 주세요.");
    return true;
  }
  async function checkConnection() {
    const id = connectionId;
    if (!state.channelId || !current(id) || expired() || offline || pendingHeartbeat?.id === id) return;
    const probe = { id };
    pendingHeartbeat = probe;
    const valid = () => pendingHeartbeat === probe && current(id);
    const sent = Date.now();
    try {
      await post(book, "heartbeat", { connectionId: id }, valid);
      if (!valid()) return;
      lastConfirmed = sent;
      if (expired()) return;
      clearTimeout(retryTimer);
      if (failures && !sdkRecovering) show({ ...state, checking:false, notice: "SOOP 연결을 다시 확인했어요." });
      failures = 0;
    } catch (error) {
      if (!valid()) return;
      if (!transient(error)) return fail();
      clearTimeout(retryTimer);
      retryTimer = setTimeout(checkConnection, [5000,15000,30000][Math.min(failures++,2)]);
      show({ ...state, checking:true, notice: "SOOP 연결을 다시 확인하고 있어요. 일부 신청이 누락될 수 있어요." });
    } finally {
      if (pendingHeartbeat === probe) pendingHeartbeat = undefined;
    }
  }
  function interruptedState() {
    return state.enabled
      ? { ...state, lastAt: Date.now(), lastResult: chatFeedback("interrupted") }
      : state;
  }
  function suspend() {
    offline = true;
    transportVersion++;
    pendingHeartbeat = undefined;
    clearTimeout(retryTimer);
    if (!state.channelId) return;
    failures ||= 1;
    show({ ...interruptedState(), offline: true, checking: true, notice: "인터넷 연결이 끊겼어요. 연결이 돌아오면 다시 확인해요. 일부 신청이 누락될 수 있어요." });
  }
  function reconnect() {
    // A queued MessagePort task can run after the browser's online event.
    if (offline) enabledAt = Date.now();
    offline = false;
    if (state.offline) show({ ...state, offline: false, notice: "SOOP 접수 상태를 다시 확인하고 있어요." });
    // SOOP continues receiving while the performer is in another tab.
    void checkConnection();
  }
  const resume = () => {
    if (document.visibilityState === "visible") void checkConnection();
  };
  const heartbeat = window.setInterval(checkConnection, 30000);
  document.addEventListener("visibilitychange", resume);
  window.addEventListener("offline", suspend);
  window.addEventListener("online", reconnect);

  async function authorize(event: MessageEvent) {
    if (event.source !== popup || event.origin !== location.origin || event.data?.type !== "soop-code") return;
    window.removeEventListener("message", authorize);
    clearInterval(checkPopup);
    clearTimeout(timeout);
    const code = event.data.code;
    if (!code || typeof code !== "string") return close("SOOP 동의를 확인하지 못했어요.");
    show({ busy: true, notice: "본인 방송의 채팅방을 확인하고 있어요." });
    timeout = window.setTimeout(fail, 45000);
    try {
      const result = await post(book, "exchange", { code }, () => !stopped);
      lastConfirmed = Date.now();
      if (stopped) return disconnect(result.connectionId);
      connectionId = result.connectionId;
      frame = document.createElement("iframe");
      frame.hidden = true;
      frame.sandbox.add("allow-scripts");
      frame.referrerPolicy = "no-referrer";
      frame.srcdoc = `<script ${import.meta.env?.DEV ? 'type="module"' : ''} src="${new URL(frameScript, location.origin).href}"></script>`;
      token = result.accessToken;
      window.addEventListener("message", attach);
      document.body.append(frame);
    } catch { fail(); }
  }

  // Binding and toggling can both finish during an SDK interruption.
  function showBound(channelId: string, enabled: boolean) {
    const checking = sdkRecovering || failures > 0 || offline;
    show({ channelId, enabled, ...(checking ? {
      checking: true, recovering: sdkRecovering,
      notice: sdkRecovering ? recoveryNotice : "SOOP 접수 상태를 확인하고 있어요.",
    } : {}) });
    if (offline) suspend();
    else if (!sdkRecovering && failures) void checkConnection();
  }

  let token = "";
  function attach(event: MessageEvent) {
    if (!frame || event.source !== frame.contentWindow || event.data !== "soop-sdk-port" || !event.ports[0]) return;
    window.removeEventListener("message", attach);
    port = event.ports[0];
    let bindingChannel: string | undefined;
    port.onmessageerror = () => fail();
    port.onmessage = ({ data }) => {
      if (stopped) return;
      if (data.type === "closed") return fail();
      if (data.type === "recovering" && bindingChannel) {
        sdkRecovering = true;
        transportVersion++;
        show({ ...interruptedState(), checking: true, recovering: true, notice: recoveryNotice });
      }
      if (data.type === "restored" && sdkRecovering) {
        if (expired() || data.channelId !== bindingChannel) return fail();
        sdkRecovering = false;
        // A probe sent before the room rejoined cannot confirm its new state.
        pendingHeartbeat = undefined;
        failures ||= 1;
        show({ ...state, checking: true, recovering: false, notice: "SOOP 접수 상태를 확인하고 있어요." });
        void checkConnection();
      }
      if (data.type === "ready" && !bindingChannel) {
        const channelId = data.channelId;
        if (typeof channelId !== "string" || !channelId.trim()) return fail();
        bindingChannel = channelId;
        void post(book, "bind", { connectionId, channelId }, () => !stopped).then(() => {
          if (stopped || expired()) return;
          clearTimeout(timeout);
          showBound(channelId, false);
        }).catch(fail);
      }
      if (data.type === "request" && !offline && !sdkRecovering && state.enabled && !state.busy) {
        const id = connectionId;
        const { senderId, nickname, message, receivedAt } = data.request;
        if (expired() || receivedAt < enabledAt) return;
        const version = transportVersion;
        const key = JSON.stringify([id, version, senderId, receivedAt, message]);
        if (pendingRequests.has(key)) return;
        pendingRequests.add(key);
        const sequence = ++latestRequest;
        const valid = () => current(id) && version === transportVersion;
        // Submissions are not idempotent. A lost response must never replay a song.
        void post(book, "submit", { connectionId: id, senderId, nickname, message, receivedAt },
          valid).then((result) => {
          if (!current(id) || expired()) return;
          if (result.kind === "approved") onQueued();
          if (!valid() || sequence !== latestRequest) return;
          show({ ...state, lastAt: Date.now(), lastResult: chatFeedback(result.code ?? result.kind) });
        }).catch((error) => {
          if (!valid()) return;
          if (!transient(error)) return fail();
          if (sequence === latestRequest) show({ ...state, lastAt: Date.now(), lastResult: chatFeedback("server_error") });
        }).finally(() => pendingRequests.delete(key));
      }
    };
    port.postMessage({ clientId, accessToken: token });
    token = "";
  }
  window.addEventListener("message", authorize);
  window.addEventListener("pagehide", leaving);
  show(state);
  return {
    close,
    async toggle() {
      if (stopped || offline || state.busy || !state.channelId || expired() || (state.checking && !state.enabled)) return;
      const enabled = !state.enabled;
      show({ ...state, busy: true });
      try {
        const result = await post(book, enabled ? "enable" : "disable", { connectionId }, () => !stopped);
        if (stopped) return disconnect(result.connectionId);
        connectionId = result.connectionId;
        if (expired()) return;
        enabledAt = Date.now();
        showBound(state.channelId, enabled);
      } catch { fail(); }
    },
  };
}
