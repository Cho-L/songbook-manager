const LOGIN_URL = "https://chzzk.naver.com/account-interlock";
const API_ORIGIN = "https://openapi.chzzk.naver.com";
const ATTEMPT_TTL_MS = 10 * 60_000;

interface ChzzkApp {
  clientId: string;
  clientSecret: string;
  redirectUri: string;
}

type Stage = "callback" | "token" | "channel" | "session" | "socket" | "chat";

export class ChzzkApiError extends Error {
  readonly stage: Stage;
  readonly status: number;

  constructor(stage: Stage, status: number) {
    super(`CHZZK ${stage} failed (${status})`);
    this.stage = stage;
    this.status = status;
  }
}

function object(value: unknown): Record<string, unknown> | null {
  return value && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : null;
}

async function api(
  fetchImpl: typeof fetch,
  stage: Stage,
  path: string,
  opts: { token?: string; body?: Record<string, string>; method?: "POST"; allowEmpty?: boolean } = {},
) {
  let response: Response;
  try {
    response = await fetchImpl(API_ORIGIN + path, {
      method: opts.method ?? "GET",
      headers: {
        Accept: "application/json",
        ...(opts.body && { "Content-Type": "application/json" }),
        ...(opts.token && { Authorization: `Bearer ${opts.token}` }),
      },
      body: opts.body ? JSON.stringify(opts.body) : undefined,
      redirect: "error",
      signal: AbortSignal.timeout(8000),
    });
  } catch {
    throw new ChzzkApiError(stage, 502);
  }
  if (!response.ok) throw new ChzzkApiError(stage, response.status);
  const body = await response.text().catch(() => { throw new ChzzkApiError(stage, 502); });
  if (opts.allowEmpty && !body.trim()) return null;
  let result: Record<string, unknown> | null;
  try {
    result = object(JSON.parse(body));
  } catch {
    throw new ChzzkApiError(stage, 502);
  }
  if (result?.code === 200) return object(result.content);
  const code = result?.code;
  throw new ChzzkApiError(stage, typeof code === "number" && code >= 400 && code <= 599 ? code : 502);
}

/** This one-time attempt must be bound to the initiating operator by its caller. */
export function createChzzkAuthorizationAttempt(app: ChzzkApp, fetchImpl: typeof fetch = fetch, now = Date.now) {
  const state = Array.from(crypto.getRandomValues(new Uint8Array(32)), (value) => value.toString(16).padStart(2, "0")).join("");
  const expiresAt = now() + ATTEMPT_TTL_MS;
  let used = false;
  const startUrl = new URL(LOGIN_URL);
  startUrl.search = new URLSearchParams({ clientId: app.clientId, redirectUri: app.redirectUri, state }).toString();
  const expected = new URL(app.redirectUri);

  return {
    url: startUrl.href,
    async finish(callback: URL) {
      if (used || now() >= expiresAt || callback.origin !== expected.origin || callback.pathname !== expected.pathname
        || callback.searchParams.getAll("state").length !== 1 || callback.searchParams.get("state") !== state) {
        throw new ChzzkApiError("callback", 400);
      }
      const codes = callback.searchParams.getAll("code");
      const code = codes[0];
      used = true;
      if (codes.length !== 1 || !code || callback.searchParams.has("error")) throw new ChzzkApiError("callback", 403);
      const content = await api(fetchImpl, "token", "/auth/v1/token", {
        method: "POST",
        body: { grantType: "authorization_code", clientId: app.clientId, clientSecret: app.clientSecret, code, state },
      });
      const token = content?.accessToken;
      if (typeof token !== "string" || !token.trim() || /\s/u.test(token)) throw new ChzzkApiError("token", 502);
      return token;
    },
  };
}

export function createChzzkReadApi(accessToken: string, fetchImpl: typeof fetch = fetch) {
  return {
    async authenticatedChannel() {
      const result = await api(fetchImpl, "channel", "/open/v1/users/me", { token: accessToken });
      if (typeof result?.channelId !== "string" || !result.channelId.trim()) throw new ChzzkApiError("channel", 502);
      return { id: result.channelId, name: typeof result.channelName === "string" ? result.channelName.trim() : "" };
    },
    async createChatSession() {
      const result = await api(fetchImpl, "session", "/open/v1/sessions/auth", { token: accessToken });
      if (typeof result?.url !== "string") throw new ChzzkApiError("session", 502);
      let url: URL;
      try {
        url = new URL(result.url);
      } catch {
        throw new ChzzkApiError("session", 502);
      }
      const officialHost = url.hostname === "nchat.naver.com" || url.hostname.endsWith(".nchat.naver.com");
      if (url.protocol !== "https:" || !officialHost || url.port || url.username || url.password) {
        throw new ChzzkApiError("session", 502);
      }
      return url;
    },
    async subscribeChat(sessionKey: string) {
      if (!sessionKey.trim()) throw new ChzzkApiError("chat", 400);
      const query = new URLSearchParams({ sessionKey });
      await api(fetchImpl, "chat", `/open/v1/sessions/events/subscribe/chat?${query}`, {
        token: accessToken, method: "POST", allowEmpty: true,
      });
    },
  };
}

export interface ChzzkProbeSocket {
  on(event: string, listener: (data: unknown) => void): void;
  removeListener(event: string, listener: (data: unknown) => void): void;
  close(): void;
}

function waitForSystem<T>(socket: ChzzkProbeSocket, read: (message: Record<string, unknown>) => T | undefined) {
  return new Promise<T>((resolve, reject) => {
    const finish = () => {
      clearTimeout(timeout);
      socket.removeListener("SYSTEM", receive);
      socket.removeListener("connect_error", disconnected);
      socket.removeListener("disconnect", disconnected);
    };
    const disconnected = () => {
      finish();
      reject(new ChzzkApiError("socket", 502));
    };
    function receive(value: unknown) {
      try {
        const message = object(typeof value === "string" ? JSON.parse(value) : value);
        if (!message) return;
        if (message.type === "revoked") throw new ChzzkApiError("chat", 403);
        const result = read(message);
        if (result === undefined) return;
        finish();
        resolve(result);
      } catch (error) {
        finish();
        reject(error instanceof ChzzkApiError ? error : new ChzzkApiError("socket", 502));
      }
    }
    const timeout = setTimeout(disconnected, 10_000);
    socket.on("SYSTEM", receive);
    socket.on("connect_error", disconnected);
    socket.on("disconnect", disconnected);
  });
}

/** Read-only pilot. A successful subscription never writes to chat or the song queue. */
export async function verifyChzzkChatPermission(
  api: ReturnType<typeof createChzzkReadApi>,
  connect: (url: URL) => ChzzkProbeSocket,
  onVerified?: (socket: ChzzkProbeSocket, channelId: string) => Promise<void>,
) {
  const channel = await api.authenticatedChannel();
  const socket = connect(await api.createChatSession());
  try {
    await subscribeVerifiedChat(api, socket, channel.id, () => onVerified?.(socket, channel.id));
    return { channelId: channel.id };
  } finally {
    socket.close();
  }
}

export async function subscribeVerifiedChat<T>(
  api: ReturnType<typeof createChzzkReadApi>,
  socket: ChzzkProbeSocket,
  channelId: string,
  onReady: () => T,
) {
  // SYSTEM acknowledgement can precede the HTTP response. Keep watching until handoff.
  let lost = false;
  const disconnect = () => { lost = true; };
  const system = (raw: unknown) => {
    try {
      const event = object(typeof raw === "string" ? JSON.parse(raw) : raw);
      if (event?.type === "revoked" || event?.type === "unsubscribed") disconnect();
    } catch { disconnect(); }
  };
  socket.on("SYSTEM", system);
  socket.on("disconnect", disconnect);
  socket.on("connect_error", disconnect);
  try {
    await registerChat(api, socket, channelId);
    if (lost) throw new ChzzkApiError("socket", 502);
    return onReady();
  } finally {
    socket.removeListener("SYSTEM", system);
    socket.removeListener("disconnect", disconnect);
    socket.removeListener("connect_error", disconnect);
  }
}

async function registerChat(api: ReturnType<typeof createChzzkReadApi>, socket: ChzzkProbeSocket, channelId: string) {
  const sessionKey = await waitForSystem(socket, (message) => {
    if (message.type !== "connected") return;
    const key = object(message.data)?.sessionKey;
    if (typeof key !== "string" || !key.trim()) throw new ChzzkApiError("session", 502);
    return key;
  });
  await Promise.all([
    waitForSystem(socket, (message) => {
      const data = object(message.data);
      if (message.type !== "subscribed" || data?.eventType !== "CHAT") return;
      if (data.channelId !== channelId) throw new ChzzkApiError("chat", 403);
      return true;
    }),
    api.subscribeChat(sessionKey),
  ]);
}
