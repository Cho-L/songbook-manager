import frameScript from "./soopFrame.ts?worker&url";
import { supabase } from "./supabaseClient";
import { chatFeedback } from "../utils/chatFeedback";

type Action = "config" | "exchange" | "bind" | "heartbeat" | "enable" | "disable" | "disconnect" | "submit";

export async function soopApi(book: string, action: Action, body: object = {}) {
  const auth = await supabase?.auth.getSession();
  const session = auth?.data.session;
  if (!session || session.user.id !== book) throw new Error();
  const response = await fetch(`/api/soop/${action}?book=${encodeURIComponent(book)}`, {
    method: "POST", redirect: "error", signal: AbortSignal.timeout(15000),
    headers: { Authorization: "Bearer " + session.access_token, "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  const result = await response.json();
  if (!response.ok) throw new Error(result?.error === "taken" ? "taken" : "unavailable");
  return result;
}

export interface SoopState {
  channelId?: string;
  busy?: boolean;
  enabled?: boolean;
  notice?: string;
}

export function startSoop(book: string, clientId: string, update: (state: SoopState) => void) {
  const url = new URL("https://openapi.sooplive.com/auth/code");
  url.search = new URLSearchParams({ client_id: clientId, response_type: "code" }).toString();
  const popup = window.open(url.href, "_blank", "popup,width=520,height=720");
  if (!popup) {
    update({ notice: "팝업을 허용한 후 다시 연결해 주세요." });
    return;
  }
  let connectionId = "";
  let stopped = false;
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
    clearInterval(heartbeat);
    clearInterval(checkPopup);
    window.removeEventListener("message", authorize);
    window.removeEventListener("message", attach);
    window.removeEventListener("pagehide", leaving);
    popup?.close();
    port?.postMessage("close");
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
  const heartbeat = window.setInterval(() => {
    if (!state.channelId || state.busy) return;
    const id = connectionId;
    void soopApi(book, "heartbeat", { connectionId: id }).catch(() => {
      if (id === connectionId && !state.busy) fail();
    });
  }, 30000);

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
      const result = await soopApi(book, "exchange", { code });
      if (stopped) return disconnect(result.connectionId);
      connectionId = result.connectionId;
      frame = document.createElement("iframe");
      frame.hidden = true;
      frame.sandbox.add("allow-scripts");
      frame.referrerPolicy = "no-referrer";
      frame.srcdoc = `<script ${import.meta.env.DEV ? 'type="module"' : ''} src="${new URL(frameScript, location.origin).href}"></script>`;
      token = result.accessToken;
      window.addEventListener("message", attach);
      document.body.append(frame);
    } catch { fail(); }
  }

  let token = "";
  function attach(event: MessageEvent) {
    if (!frame || event.source !== frame.contentWindow || event.data !== "soop-sdk-port" || !event.ports[0]) return;
    window.removeEventListener("message", attach);
    port = event.ports[0];
    port.onmessage = ({ data }) => {
      if (stopped) return;
      if (data.type === "closed") return fail();
      if (data.type === "ready") {
        const channelId = data.channelId;
        void soopApi(book, "bind", { connectionId, channelId }).then(() => {
          clearTimeout(timeout);
          show({ channelId, enabled: false });
        }).catch(fail);
      }
      if (data.type === "request" && state.enabled && !state.busy) {
        const id = connectionId;
        const { senderId, nickname, message, receivedAt } = data.request;
        void soopApi(book, "submit", { connectionId: id, senderId, nickname, message, receivedAt }).then((result) => {
          if (id !== connectionId || state.busy) return;
          show({ ...state, notice: chatFeedback(result.code ?? result.kind) });
        }).catch(() => {
          if (id === connectionId && !state.busy) fail();
        });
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
      if (stopped || state.busy || !state.channelId) return;
      const enabled = !state.enabled;
      show({ ...state, busy: true });
      try {
        const result = await soopApi(book, enabled ? "enable" : "disable", { connectionId });
        if (stopped) return disconnect(result.connectionId);
        connectionId = result.connectionId;
        show({ channelId: state.channelId, enabled });
      } catch { fail(); }
    },
  };
}
