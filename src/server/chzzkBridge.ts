import { requestQuery } from "../utils/chatCommand";
import { parseChatVote } from "../utils/chatVote";
import { chatCatalog } from "./readBookSongs";
import { isUuid } from "../utils/songRequest";
import { createChatSongRequestIntake } from "./chatSongRequest";
import { ChzzkApiError, createChzzkAuthorizationAttempt, createChzzkReadApi, subscribeVerifiedChat, type ChzzkProbeSocket } from "./chzzkApi";
import { openChzzkSocket } from "./chzzkSocket";
import { json, type SongRequestEnv } from "./songRequestHandler";

interface Env extends SongRequestEnv {
  CHZZK_CLIENT_ID: string;
  CHZZK_CLIENT_SECRET: string;
  CHZZK_SITE_ORIGIN: string;
}
interface Connection {
  channelId: string;
  socket: ChzzkProbeSocket;
  accepting: boolean;
  connectionId: string;
  channelName: string;
  enabledAt: number;
  last: string;
  lastAt?: number;
  retry?: ReturnType<typeof setTimeout>;
  recovering?: boolean;
  candidate?: ChzzkProbeSocket;
  failures: number;
  stable?: ReturnType<typeof setTimeout>;
  expires: ReturnType<typeof setTimeout>;
}
interface Login {
  bookId: string;
  browser: string;
  finishing?: boolean;
  attempt: ReturnType<typeof createChzzkAuthorizationAttempt>;
  timer: ReturnType<typeof setTimeout>;
}
const cookie = "__Host-chzzk-login";
const callback = "/api/chzzk/callback";

function parseEvent(raw: unknown) {
  try {
    const value = typeof raw === "string" ? JSON.parse(raw) : raw;
    return value && typeof value === "object" ? value as Record<string, unknown> : null;
  } catch {
    return null;
  }
}

// One coordinator enforces exclusive channel ownership across all active books.
// OAuth attempts and live connections are intentionally scoped to this instance.
export class ChzzkBridge {
  private readonly env: Env;
  private readonly request: typeof fetch;
  private readonly connect: typeof openChzzkSocket;
  private readonly logins = new Map<string, Login>();
  private readonly connections = new Map<string, Connection>();

  constructor(_ctx: unknown, env: Env, request = fetch, connect = openChzzkSocket) {
    this.env = env;
    // This Worker compatibility date supports manual redirects. Never forward credentials to another host.
    this.request = (input, init) => request(input, { ...init, redirect: "manual" });
    this.connect = connect;
  }

  async fetch(request: Request): Promise<Response> {
    const url = new URL(request.url);
    const env = this.env;
    if (!env.CHZZK_CLIENT_ID || !env.CHZZK_CLIENT_SECRET || !env.SUPABASE_URL ||
        !env.SUPABASE_SERVICE_ROLE_KEY || url.origin !== env.CHZZK_SITE_ORIGIN) {
      return json(503, { error: "unavailable" });
    }
    if (url.pathname === callback && request.method === "GET") return this.finish(request, url);
    const action = url.pathname.slice("/api/chzzk/".length);
    if (!["status", "start", "enable", "disable", "disconnect"].includes(action)) return json(404, {});
    if (request.method !== "POST" || request.headers.get("Origin") !== url.origin) return json(403, {});
    const bookId = url.searchParams.get("book");
    const authorization = request.headers.get("Authorization");
    if (!isUuid(bookId) || !authorization?.startsWith("Bearer ")) return json(401, {});
    try {
      const auth = await this.request(new URL("/auth/v1/user", env.SUPABASE_URL), {
        headers: { apikey: env.SUPABASE_SERVICE_ROLE_KEY, Authorization: authorization },
        signal: AbortSignal.timeout(8000),
      });
      if (!auth.ok || (await auth.json()).id !== bookId) return json(403, {});
    } catch {
      return json(502, {});
    }

    const current = this.connections.get(bookId);
    if (action === "start") {
      if (current) return json(409, {});
      this.cancelLogin(bookId);
      const browser = crypto.randomUUID();
      const attempt = createChzzkAuthorizationAttempt({
        clientId: env.CHZZK_CLIENT_ID, clientSecret: env.CHZZK_CLIENT_SECRET, redirectUri: url.origin + callback,
      }, this.request);
      const state = new URL(attempt.url).searchParams.get("state")!;
      const timer = setTimeout(() => this.logins.delete(state), 600_000);
      this.logins.set(state, { bookId, browser, attempt, timer });
      return json(200, { url: attempt.url }, {
        "Set-Cookie": `${cookie}=${browser}; HttpOnly; Secure; Path=/; SameSite=Lax; Max-Age=600`,
      });
    }
    if (!current) return json(action === "status" ? 200 : 409, { connected: false });
    if (action !== "status") {
      if (request.headers.get("X-Chzzk-Connection") !== current.connectionId) return json(409, {});
      if (action === "disconnect") {
        this.stop(bookId, current);
        return json(200, { connected: false });
      }
      if (current.recovering && action === "enable") return json(409, {});
      current.lastAt = undefined;
      current.accepting = action === "enable";
      current.enabledAt = Date.now();
      current.connectionId = crypto.randomUUID();
      current.last = "";
    }
    const { channelId, channelName, connectionId, accepting, last } = current;
    return json(200, { connected: true, channelId, channelName, connectionId, accepting, last, lastAt: current.lastAt, recovering: !!current.recovering });
  }

  private cancelLogin(bookId: string) {
    for (const [state, login] of this.logins) {
      if (login.bookId === bookId) {
        clearTimeout(login.timer);
        this.logins.delete(state);
      }
    }
  }

  private async finish(request: Request, url: URL) {
    const state = url.searchParams.get("state") ?? "";
    const login = this.logins.get(state);
    const cookies = request.headers.get("Cookie")?.split(";").map((item) => item.trim());
    if (!login || login.finishing || !cookies?.includes(`${cookie}=${login.browser}`)) {
      return new Response("로그인 요청이 만료됐어요. 신청곡 관리에서 다시 연결해 주세요.", { status: 400, headers: {
        "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store", "Referrer-Policy": "no-referrer",
      } });
    }
    login.finishing = true;
    const { bookId, attempt } = login;
    const redirect = (result: string) => new Response(null, { status: 303, headers: {
      Location: `${url.origin}/books/${bookId}/requests?chzzk=${result}`,
      "Cache-Control": "no-store", "Referrer-Policy": "no-referrer",
      "Set-Cookie": `${cookie}=; HttpOnly; Secure; Path=/; SameSite=Lax; Max-Age=0`,
    } });
    let socket: ChzzkProbeSocket | undefined;
    try {
      const api = createChzzkReadApi(await attempt.finish(url), this.request);
      const channel = await api.authenticatedChannel();
      const candidate = await this.connect(await api.createChatSession(), this.request);
      socket = candidate;
      return await subscribeVerifiedChat(api, candidate, channel.id, () => {
        if (this.logins.get(state) !== login || this.connections.has(bookId)) return redirect("expired");
        if ([...this.connections.values()].some((entry) => entry.channelId === channel.id)) return redirect("taken");
        this.listen(bookId, channel.id, channel.name, candidate, api);
        socket = undefined;
        return redirect("connected");
      });
    } catch {
      return redirect("failed");
    } finally {
      socket?.close();
      clearTimeout(login.timer);
      this.logins.delete(state);
    }
  }

  private stop(bookId: string, connection: Connection) {
    if (this.connections.get(bookId) !== connection) return;
    this.connections.delete(bookId);
    clearTimeout(connection.expires);
    clearTimeout(connection.retry);
    clearTimeout(connection.stable);
    connection.candidate?.close();
    connection.socket.close();
  }

  private listen(bookId: string, channelId: string, channelName: string, socket: ChzzkProbeSocket,
    api: ReturnType<typeof createChzzkReadApi>) {
    const stop = () => this.stop(bookId, connection);
    const connection: Connection = {
      channelId, channelName, socket, accepting: false, enabledAt: 0, failures: 0,
      connectionId: crypto.randomUUID(), last: "", expires: setTimeout(stop, 12 * 3600_000),
    };
    this.connections.set(bookId, connection);
    const current = () => this.connections.get(bookId) === connection;
    // Reuse only this in-memory grant within the original lifetime. No chat replay.
    const retry = () => {
      if (!current()) return;
      const delay = [2000, 5000, 15000][connection.failures++];
      if (!delay) return stop();
      connection.retry = setTimeout(async () => {
        if (!current()) return;
        let candidate: ChzzkProbeSocket | undefined;
        try {
          const channel = await api.authenticatedChannel();
          if (!current() || channel.id !== channelId) return stop();
          const session = await api.createChatSession();
          if (!current()) return;
          candidate = await this.connect(session, this.request);
          if (!current()) return;
          connection.candidate = candidate;
          const next = candidate;
          next.on("SYSTEM", raw => {
            const type = parseEvent(raw)?.type;
            if (connection.candidate === next && (type === "revoked" || type === "unsubscribed")) stop();
          });
          await subscribeVerifiedChat(api, next, channelId, () => {
            if (!current()) return;
            connection.candidate = undefined;
            connection.socket = next;
            connection.recovering = false;
            connection.enabledAt = Date.now();
            connection.stable = setTimeout(() => { connection.failures = 0; }, 60000);
            attach(next);
            candidate = undefined;
          });
        } catch (error) {
          if (error instanceof ChzzkApiError && [401,403].includes(error.status)) stop();
          else retry();
        } finally {
          connection.candidate = undefined;
          candidate?.close();
        }
      }, delay);
    };
    const attach = (live: ChzzkProbeSocket) => {
      const valid = () => current() && connection.socket === live && !connection.recovering;
      live.on("disconnect", () => {
        if (!valid()) return;
        clearTimeout(connection.stable);
        connection.recovering = true;
        // A short outage can start and finish between two status polls.
        if (connection.accepting) {
          connection.last = "interrupted";
          connection.lastAt = Date.now();
        }
        connection.connectionId = crypto.randomUUID();
        retry();
      });
      live.on("SYSTEM", (raw) => {
        const type = parseEvent(raw)?.type;
        if (current() && connection.socket === live && (type === "revoked" || type === "unsubscribed")) stop();
      });
      this.receive(bookId, connection, live, valid);
    };
    attach(socket);
  }

  private receive(bookId: string, connection: Connection, socket: ChzzkProbeSocket, valid: () => boolean) {
    const { channelId } = connection;
    const feedback = (code: string) => {
      connection.last = code;
      connection.lastAt = Date.now();
    };
    let queue = Promise.resolve();
    const catalog = chatCatalog();
    // Only retain event identities while the serialized work is pending.
    const pending = new Set<string>();
    socket.on("CHAT", (raw) => {
      if (!connection.accepting || !valid()) return;
      const event = parseEvent(raw);
      if (!event || event.channelId !== channelId || typeof event.content !== "string") return;
      const message = event.content.normalize("NFKC").trim();
      const vote = parseChatVote(message);
      if (message.length > 300 || (!vote && !requestQuery(message))) return;
      const senderId = event.senderChannelId;
      const nickname = vote ? "투표" : parseEvent(event.profile)?.nickname;
      if (typeof senderId !== "string" || typeof nickname !== "string") return;
      if (typeof event.messageTime !== "number" || !Number.isSafeInteger(event.messageTime) ||
          event.messageTime < connection.enabledAt) {
        feedback("stale_message");
        return;
      }
      const messageTime = Math.min(event.messageTime, Date.now());
      const { connectionId } = connection;
      const active = () => this.connections.get(bookId) === connection && connection.accepting && connection.connectionId === connectionId;
      const key = JSON.stringify([connectionId, senderId, event.messageTime, message]);
      if (pending.has(key)) return;
      if (pending.size >= 30) {
        feedback("busy");
        return;
      }
      pending.add(key);
      queue = queue.then(async () => {
        if (!active()) return;
        const guarded: typeof fetch = (input, init) => active()
          ? this.request(input, init) : Promise.reject(new Error("Stopped"));
        const submit = createChatSongRequestIntake([{ platform: "chzzk", channelId, bookId }], this.env,
          () => catalog(bookId, connectionId, this.env, guarded), guarded);
        const result = await submit({ platform: "chzzk", channelId, senderId, nickname, message, messageTime });
        if (active()) feedback(result.kind === "rejected" ? result.code : result.kind);
      }).catch(() => {
        if (active()) feedback("server_error");
      }).finally(() => { pending.delete(key); });
    });
  }
}
