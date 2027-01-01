import { isUuid } from "../utils/songRequest";
import { createChatSongRequestIntake } from "./chatSongRequest";
import { chatCatalog } from "./readBookSongs";
import { json, type SongRequestEnv } from "./songRequestHandler";

interface Env extends SongRequestEnv {
  SOOP_CLIENT_ID: string;
  SOOP_CLIENT_SECRET: string;
  SOOP_SITE_ORIGIN: string;
}

interface Connection {
  catalog: ReturnType<typeof chatCatalog>;
  connectionId: string;
  channelId?: string;
  enabledAt: number;
  expiresAt: number;
  idleAt: number;
  timer?: ReturnType<typeof setTimeout>;
  inflight: number;
}

const idleMs = 3 * 60_000;
const maxLifetime = 12 * 3600_000;
const actions = ["config", "exchange", "bind", "enable", "disable", "disconnect", "submit", "heartbeat"];
const stale = () => json(409, { error: "stale" });
const validText = (value: unknown, limit: number): value is string =>
  typeof value === "string" && value.length <= limit && !!value.trim();

async function readBody(request: Request): Promise<Record<string, unknown> | Response> {
  if (!request.body) return {};
  const reader = request.body.getReader();
  const buffer = new Uint8Array(4096);
  let length = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      if (value.length > buffer.length - length) {
        void reader.cancel().catch(() => {});
        return json(413, {});
      }
      buffer.set(value, length);
      length += value.length;
    }
    const data = JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(buffer.subarray(0, length)));
    return data && typeof data === "object" && !Array.isArray(data) ? data : json(400, {});
  } catch {
    return json(400, {});
  } finally {
    reader.releaseLock();
  }
}

// One coordinator for all books. SOOP's browser SDK does not sign room IDs or
// messages. Treat these as imports by an authenticated owner into their own book.
export class SoopBridge {
  private readonly env: Env;
  private readonly request: typeof fetch;
  private readonly connections = new Map<string, Connection>();

  constructor(_ctx: unknown, env: Env, request = fetch) {
    this.env = env;
    this.request = (input, init) => request(input, { ...init, redirect: "manual" });
  }

  async fetch(request: Request): Promise<Response> {
    const url = new URL(request.url);
    const env = this.env;
    if (!env.SOOP_CLIENT_ID || !env.SOOP_CLIENT_SECRET || !env.SUPABASE_URL ||
        !env.SUPABASE_SERVICE_ROLE_KEY || env.SOOP_SITE_ORIGIN !== url.origin) {
      return json(503, { error: "unavailable" });
    }
    const action = url.pathname.split("/").pop()!;
    if (!actions.includes(action) || url.pathname !== "/api/soop/" + action) return json(404, {});
    if (request.method !== "POST" || request.headers.get("Origin") !== url.origin) return json(403, {});
    const bookId = url.searchParams.get("book");
    const authorization = request.headers.get("Authorization");
    if (!isUuid(bookId) || !authorization?.startsWith("Bearer ")) return json(401, {});
    const body = await readBody(request);
    if (body instanceof Response) return body;
    try {
      const auth = await this.request(new URL("/auth/v1/user", env.SUPABASE_URL), {
        headers: { apikey: env.SUPABASE_SERVICE_ROLE_KEY, Authorization: authorization },
        signal: AbortSignal.timeout(8000),
      });
      if (auth.status === 429 || auth.status >= 500) return json(502, {});
      if (!auth.ok || (await auth.json()).id !== bookId) return json(403, {});
      if (action === "config") return json(200, { clientId: env.SOOP_CLIENT_ID });
      if (action === "exchange") return await this.exchange(bookId, body.code);
    } catch {
      return json(502, {});
    }

    const current = this.connections.get(bookId);
    if (!current || !this.live(bookId, current) || current.connectionId !== body.connectionId) return stale();
    if (action === "disconnect") {
      this.stop(bookId, current);
      return json(200, {});
    }
    if (action === "heartbeat") {
      current.idleAt = Date.now() + idleMs;
      return json(200, {});
    }
    if (action === "bind") {
      if (current.channelId) return stale();
      if (!validText(body.channelId, 128)) return json(400, {});
      const channelId = body.channelId.trim().toLowerCase();
      for (const [id, other] of this.connections) {
        if (other.channelId === channelId && this.live(id, other)) return json(409, { error: "taken" });
      }
      current.channelId = channelId;
    } else {
      if (!current.channelId) return stale();
      if (action === "submit") return this.submit(bookId, current, current.channelId, body);
      current.enabledAt = action === "enable" ? Date.now() : 0;
      current.connectionId = crypto.randomUUID();
    }
    return json(200, { connectionId: current.connectionId });
  }

  private async exchange(bookId: string, code: unknown) {
    if (!validText(code, 2048)) return json(400, {});
    const before = this.connections.get(bookId);
    const version = before?.connectionId;
    const response = await this.request("https://openapi.sooplive.com/auth/token", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        grant_type: "authorization_code", client_id: this.env.SOOP_CLIENT_ID,
        client_secret: this.env.SOOP_CLIENT_SECRET, code,
      }),
      signal: AbortSignal.timeout(8000),
    });
    if (!response.ok) return json(502, {});
    const { access_token: accessToken, expires_in: expiresIn } = await response.json();
    const seconds = typeof expiresIn === "string" ? Number(expiresIn) : expiresIn;
    if (!validText(accessToken, 8192) || (seconds !== undefined && (!Number.isSafeInteger(seconds) || seconds <= 0))) {
      return json(502, {});
    }
    if (this.connections.get(bookId)?.connectionId !== version) return stale();
    if (before) this.stop(bookId, before);
    const current: Connection = {
      catalog: chatCatalog(), connectionId: crypto.randomUUID(), enabledAt: 0, inflight: 0,
      expiresAt: Date.now() + Math.min(maxLifetime, (seconds ?? 43200) * 1000),
      idleAt: Date.now() + idleMs,
    };
    this.connections.set(bookId, current);
    const check = () => {
      if (!this.live(bookId, current)) return;
      current.timer = setTimeout(check, Math.min(current.idleAt, current.expiresAt) - Date.now());
      (current.timer as unknown as { unref?: () => void }).unref?.();
    };
    check();
    return json(200, { accessToken, connectionId: current.connectionId });
  }

  private stop(bookId: string, current: Connection) {
    clearTimeout(current.timer);
    this.connections.delete(bookId);
  }

  private live(bookId: string, current: Connection) {
    if (this.connections.get(bookId) !== current) return false;
    if (Date.now() < Math.min(current.idleAt, current.expiresAt)) return true;
    this.stop(bookId, current);
    return false;
  }

  private async submit(bookId: string, current: Connection, channelId: string, body: Record<string, unknown>) {
    if (!current.enabledAt) return stale();
    const { senderId, nickname, message, receivedAt } = body;
    if (!validText(senderId, 128) || !validText(nickname, 128) || !validText(message, 300) ||
        typeof receivedAt !== "number" || !Number.isSafeInteger(receivedAt)) return json(200, { kind: "rejected", code: "bad_request" });
    const now = Date.now();
    if (receivedAt < current.enabledAt || receivedAt < now - 120_000 || receivedAt > now + 30_000) {
      return json(200, { kind: "rejected", code: "stale_message" });
    }
    if (current.inflight >= 4) return json(200, { kind: "rejected", code: "busy" });
    const { connectionId } = current;
    const active = () => this.live(bookId, current) && current.enabledAt > 0 && current.connectionId === connectionId;
    const guarded: typeof fetch = (input, init) => active()
      ? this.request(input, init) : Promise.reject(new Error("Stopped"));
    const submit = createChatSongRequestIntake([{ platform: "soop", channelId, bookId }], this.env,
      () => current.catalog(bookId, connectionId, this.env, guarded), guarded);
    current.inflight++;
    try {
      const result = await submit({ platform: "soop", channelId, senderId, nickname, message,
        messageTime: Math.min(now, receivedAt) });
      if (!active()) return stale();
      return json(200, result.kind === "rejected" ? result : { kind: result.kind });
    } finally {
      current.inflight--;
    }
  }
}
