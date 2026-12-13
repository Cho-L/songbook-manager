import type { Song } from "../types/song";
import { isUuid } from "../utils/songRequest";
import { createChatSongRequestIntake } from "./chatSongRequest";
import { createChzzkAuthorizationAttempt, createChzzkReadApi, subscribeVerifiedChat, type ChzzkProbeSocket } from "./chzzkApi";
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
      current.accepting = action === "enable";
      current.enabledAt = Date.now();
      current.connectionId = crypto.randomUUID();
      current.last = "";
    }
    const { channelId, channelName, connectionId, accepting, last } = current;
    return json(200, { connected: true, channelId, channelName, connectionId, accepting, last });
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
        this.listen(bookId, channel.id, channel.name, candidate);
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
    connection.socket.close();
  }

  private listen(bookId: string, channelId: string, channelName: string, socket: ChzzkProbeSocket) {
    const stop = () => this.stop(bookId, connection);
    const connection: Connection = {
      channelId, channelName, socket, accepting: false, enabledAt: 0,
      connectionId: crypto.randomUUID(), last: "", expires: setTimeout(stop, 12 * 3600_000),
    };
    this.connections.set(bookId, connection);
    socket.on("disconnect", stop);
    socket.on("SYSTEM", (raw) => {
      const event = parseEvent(raw);
      if (event?.type === "revoked" || event?.type === "unsubscribed") stop();
    });

    let queue = Promise.resolve();
    let backlog = 0;
    socket.on("CHAT", (raw) => {
      if (!connection.accepting || this.connections.get(bookId) !== connection) return;
      const event = parseEvent(raw);
      if (!event || event.channelId !== channelId || typeof event.content !== "string") return;
      const message = event.content.normalize("NFKC").trim();
      if (!/^!신청\s+\S/u.test(message) || message.length > 300) return;
      const senderId = event.senderChannelId;
      const nickname = parseEvent(event.profile)?.nickname;
      if (typeof senderId !== "string" || typeof nickname !== "string") return;
      if (backlog >= 30) {
        connection.last = "busy";
        return;
      }
      if (typeof event.messageTime !== "number" || !Number.isSafeInteger(event.messageTime) ||
          event.messageTime < connection.enabledAt) {
        connection.last = "stale_message";
        return;
      }
      const messageTime = Math.min(event.messageTime, Date.now());
      const { connectionId } = connection;
      const active = () => this.connections.get(bookId) === connection && connection.accepting && connection.connectionId === connectionId;
      backlog++;
      queue = queue.then(async () => {
        if (!active()) return;
        const submit = createChatSongRequestIntake([{ platform: "chzzk", channelId, bookId }], this.env,
          () => this.readSongs(bookId),
          (input, init) => active() ? this.request(input, init) : Promise.reject(new Error("Stopped")));
        const result = await submit({ platform: "chzzk", channelId, senderId, nickname, message, messageTime });
        if (active()) connection.last = result.kind === "rejected" ? result.code : result.kind;
      }).catch(() => {
        if (active()) connection.last = "server_error";
      }).finally(() => { backlog--; });
    });
  }

  private async readSongs(bookId: string) {
    const key = this.env.SUPABASE_SERVICE_ROLE_KEY!;
    const url = new URL("/rest/v1/songs", this.env.SUPABASE_URL);
    url.searchParams.set("owner_id", "eq." + bookId);
    url.searchParams.set("select", "id,owner_id,updated_at,title,artist,title_aliases,artist_aliases");
    url.searchParams.set("order", "id.asc");
    url.searchParams.set("limit", "500");
    const songs: Song[] = [];
    while (true) {
      url.searchParams.set("offset", String(songs.length));
      const response = await this.request(url.href, {
        headers: { apikey: key, Authorization: "Bearer " + key },
        signal: AbortSignal.timeout(8000),
      });
      if (response.status === 400 && url.searchParams.get("select")?.includes("title_aliases")) {
        const failure = await response.json().catch(() => null);
        if (failure?.code === "42703" && /title_aliases|artist_aliases/.test(failure.message)) {
          url.searchParams.set("select", "id,owner_id,updated_at,title,artist");
          continue;
        }
      }
      if (!response.ok) throw new Error("Song lookup failed");
      const page = await response.json();
      if (!Array.isArray(page)) throw new Error("Invalid songs");
      if (!page.length) return songs;
      for (const row of page) {
        if (row.owner_id !== bookId || !isUuid(row.id)) throw new Error("Invalid book");
        songs.push({
          id: row.id, ownerId: bookId, title: row.title, artist: row.artist,
          titleAliases: row.title_aliases ?? [], artistAliases: row.artist_aliases ?? [],
          tags: [], favorite: false, createdAt: "", updatedAt: row.updated_at,
        });
      }
    }
  }
}
