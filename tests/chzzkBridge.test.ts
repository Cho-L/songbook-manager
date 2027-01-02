import test from "node:test";
import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import { setTimeout as delay } from "node:timers/promises";
import { ChzzkBridge } from "../src/server/chzzkBridge";
import { openChzzkSocket } from "../src/server/chzzkSocket";

const origin = "https://book.example";
const a = "10000000-0000-4000-8000-00000000000a";
const b = "10000000-0000-4000-8000-00000000000b";
const env = {
  CHZZK_SITE_ORIGIN: origin, CHZZK_CLIENT_ID: "fixture", CHZZK_CLIENT_SECRET: "private-fixture",
  SUPABASE_URL: "https://db.example", SUPABASE_SERVICE_ROLE_KEY: "test-key",
};

function setup(loss?: string) {
  const writes: Record<string, string>[] = [];
  const sockets = new Map<string, EventEmitter>();
  const ok = (content: object) => Response.json({ code: 200, content });
  let catalogGate = Promise.resolve();
  const bridge = new ChzzkBridge({}, env, async (input, init) => {
    const url = new URL(String(input));
    const id = new Headers(init?.headers).get("Authorization")?.slice(7) ?? "";
    switch (url.pathname) {
      case "/auth/v1/user": return Response.json({ id });
      case "/auth/v1/token": return ok({ accessToken: JSON.parse(String(init?.body)).code });
      case "/open/v1/users/me": return ok({ channelId: id, channelName: "모의 채널" });
      case "/open/v1/sessions/auth": return ok({ url: "https://test.nchat.naver.com/?auth=" + id });
      case "/open/v1/sessions/events/subscribe/chat":
        sockets.get(id)?.emit("SYSTEM", { type: "subscribed", data: { eventType: "CHAT", channelId: id } });
        if (loss === "disconnect") sockets.get(id)?.emit(loss);
        else if (loss) sockets.get(id)?.emit("SYSTEM", JSON.stringify({ type: loss }));
        return ok({});
      case "/rest/v1/songs": {
        await catalogGate;
        const book = url.searchParams.get("owner_id")?.slice(3);
        return Response.json(url.searchParams.get("offset") === "0"
          ? [{ owner_id: book, id: book, updated_at: "2026-12-01T00:00:00Z", title: "밤편지", artist: "아이유" }] : []);
      }
      case "/rest/v1/rpc/chat_poll_vote":
        writes.push(JSON.parse(String(init?.body)));
        return Response.json("accepted");
      case "/rest/v1/rpc/submit_verified_chat_song_request":
        writes.push(JSON.parse(String(init?.body)));
        return Response.json({ ok: true, id: "request" });
      default: throw new Error("Unexpected endpoint");
    }
  }, async (url) => {
    const socket = new EventEmitter();
    sockets.set(url.searchParams.get("auth")!, socket);
    setImmediate(() => socket.emit("SYSTEM", { type: "connected", data: { sessionKey: "test" } }));
    return Object.assign(socket, { close() { socket.emit("disconnect"); } });
  });
  async function control(book: string, action: string, user = book, version?: string): Promise<Response> {
    if (version === undefined && !["status", "start"].includes(action)) {
      version = (await (await control(book, "status")).json()).connectionId;
    }
    return bridge.fetch(new Request(`${origin}/api/chzzk/${action}?book=${book}`, {
      method: "POST", headers: { Origin: origin, Authorization: "Bearer " + user, "X-Chzzk-Connection": version ?? "" },
    }));
  }
  async function link(book: string, channel: string) {
    const start = await control(book, "start");
    const browser = start.headers.get("Set-Cookie")!.split(";")[0];
    const login = new URL((await start.json()).url);
    assert.equal(login.searchParams.get("redirectUri"), origin + "/api/chzzk/callback");
    assert.equal(login.href.includes(env.CHZZK_CLIENT_SECRET), false);
    const url = new URL(login.searchParams.get("redirectUri")!);
    url.searchParams.set("state", login.searchParams.get("state")!);
    url.searchParams.set("code", channel);
    assert.equal((await bridge.fetch(new Request(url))).status, 400);
    const finish = () => bridge.fetch(new Request(url, { headers: { Cookie: browser } }));
    const result = await finish();
    assert.equal((await finish()).status, 400);
    return result.headers.get("Location");
  }
  return { control, link, sockets, writes, pauseCatalog() {
    const gate = Promise.withResolvers<void>();
    catalogGate = gate.promise;
    return gate.resolve;
  } };
}
const chat = { get messageTime() { return Date.now(); }, channelId: "one", senderChannelId: "viewer", profile: { nickname: "시청자" }, content: "!신청 밤편" };

test("only the authenticated owner can connect, enable and receive their own channel", async (t) => {
  const { control, link, sockets, writes } = setup();
  t.after(async () => { await control(a, "disconnect"); await control(b, "disconnect"); });
  assert.equal((await control(a, "start", b)).status, 403);
  assert.equal(await link(a, "one"), origin + "/books/" + a + "/requests?chzzk=connected");
  const one = sockets.get("one")!;
  one.emit("CHAT", chat);
  assert.match((await link(b, "one"))!, /chzzk=taken/);
  assert.match((await link(b, "two"))!, /chzzk=connected/);
  await control(a, "enable");
  await control(b, "enable");
  one.emit("CHAT", { ...chat, channelId: "two" });
  sockets.get("two")!.emit("CHAT", chat);
  one.emit("CHAT", JSON.stringify(chat));
  sockets.get("two")!.emit("CHAT", { ...chat, channelId: "two" });
  for (let i = 0; i < 100 && writes.length < 2; i++) await delay(5);
  assert.deepEqual(writes.map((row) => row.p_book_id).sort(), [a, b]);
  assert.ok(writes.every((row) => row.p_book_id === row.p_song_id && row.p_source === "chzzk"));
  one.emit("SYSTEM", JSON.stringify({ type: "revoked" }));
  assert.equal((await (await control(a, "status")).json()).connected, false);
});

test("pausing cancels buffered requests even if immediately re-enabled", async (t) => {
  const { control, link, sockets, writes, pauseCatalog } = setup();
  t.after(async () => { await control(a, "disconnect"); });
  await link(a, "one");
  const release = pauseCatalog();
  await control(a, "enable");
  sockets.get("one")!.emit("CHAT", chat);
  await delay(5);
  await control(a, "disable");
  sockets.get("one")!.emit("CHAT", chat);
  await control(a, "enable");
  release();
  await delay(30);
  assert.equal(writes.length, 0);
});

test("Worker socket upgrades using EIO3, dispatches events and releases its heartbeat", async () => {
  const ws = Object.assign(new EventTarget(), { accept() {}, close() {}, send() {} });
  const socket = await openChzzkSocket(new URL("https://test.nchat.naver.com/?auth=fixture"), async (input) => {
    assert.equal(String(input), "https://test.nchat.naver.com/socket.io/?auth=fixture&EIO=3&transport=websocket");
    return { status: 101, webSocket: ws } as unknown as Response;
  });
  const events: unknown[] = [];
  socket.on("CHAT", (value) => events.push(value));
  ws.dispatchEvent(new MessageEvent("message", { data: '0{"pingInterval":25000,"pingTimeout":60000}' }));
  ws.dispatchEvent(new MessageEvent("message", { data: '42["CHAT",{"content":"!신청 밤편지"}]' }));
  socket.close();
  assert.deepEqual(events, [{ content: "!신청 밤편지" }]);
});

test("disconnect or loss of permission during subscription cannot publish a dead connection", async (t) => {
  for (const reason of ["disconnect", "revoked", "unsubscribed"]) {
    const { link, control } = setup(reason);
    t.after(async () => { await control(a, "disconnect"); });
    assert.match((await link(a, "one"))!, /chzzk=failed/);
    assert.deepEqual(await (await control(a, "status")).json(), { connected: false });
  }
});

test("stale controls and delayed chat cannot affect a replacement connection", async (t) => {
  const { link, control, sockets, writes } = setup();
  t.after(async () => { await control(a, "disconnect"); });
  await link(a, "one");
  const old = await (await control(a, "status")).json();
  await control(a, "disconnect");
  await link(a, "two");
  for (const action of ["enable", "disable", "disconnect"]) {
    assert.equal((await control(a, action, a, old.connectionId)).status, 409);
    assert.equal((await control(a, action, a, "")).status, 409);
  }
  const current = await (await control(a, "status")).json();
  assert.equal(current.channelName, "모의 채널");
  assert.equal(current.accepting, false);
  await control(a, "enable");
  assert.equal((await control(a, "disable", a, current.connectionId)).status, 409);
  for (const messageTime of [undefined, Date.now() - 60000]) {
    sockets.get("two")!.emit("CHAT", { ...chat, channelId: "two", messageTime });
  }
  await delay(20);
  assert.equal(writes.length, 0);
  assert.equal((await (await control(a, "status")).json()).last, "stale_message");
});

test("CHZZK forwards votes only on the enabled channel with a scoped key", async (t) => {
  const { control, link, sockets, writes } = setup();
  t.after(async () => { await control(a, "disconnect"); });
  await link(a, "one");
  const socket = sockets.get("one")!;
  await control(a, "enable");
  socket.emit("CHAT", { ...chat, channelId: "two", content: "!투표 2" });
  socket.emit("CHAT", { ...chat, content: "!투표 1" });
  socket.emit("CHAT", { ...chat, content: "!투표 3" });
  for (let i = 0; i < 100 && writes.length < 2; i++) await delay(5);
  assert.deepEqual(writes.map(w => w.p_choice), [1, 3]);
  assert.equal(writes[0].p_book, a);
  assert.match(String(writes[0].p_key), /^[a-f0-9]{64}$/);
  assert.equal(writes[0].p_key, writes[1].p_key);
  assert.doesNotMatch(JSON.stringify(writes), /viewer|시청자|투표/);
});

test("CHZZK re-verifies the same channel, ignores the old socket and does not reopen after disconnect", async t=>{
  const {control,link,sockets,writes} = setup();
  await link(a,"one");
  t.after(async()=>{await control(a,"disconnect");});
  await control(a,"enable");
  const old = sockets.get("one")!;
  const status = async()=> (await control(a,"status")).json();
  const before = await status();
  old.emit("disconnect");
  assert.equal((await status()).recovering,true);
  old.emit("CHAT",chat);
  assert.equal((await control(a,"enable",a,before.connectionId)).status,409);
  for(let i=0;i<150 && (await status()).recovering;i++) await delay(25);
  const restored = await status();
  assert.equal(restored.recovering,false);
  assert.equal(restored.accepting,true);
  assert.equal(restored.last, "interrupted");
  assert.notEqual(sockets.get("one"),old);
  old.emit("CHAT",chat);
  old.emit("disconnect");
  sockets.get("one")!.emit("CHAT",{...chat,content:"!신청밤편지"});
  for(let i=0;i<100&&!writes.length;i++) await delay(5);
  assert.equal(writes.length,1);
  assert.ok((await status()).lastAt);
  assert.notEqual((await status()).last, "interrupted");
  sockets.get("one")!.emit("disconnect");
  await control(a,"disconnect");
  await delay(2100);
  assert.equal((await status()).connected,false);
});

test("CHZZK repeated delivery cannot submit twice or suppress another viewer", async t => {
  const { control, link, sockets, writes } = setup();
  t.after(async () => { await control(a, "disconnect"); });
  await link(a, "one");
  await control(a, "enable");
  const socket = sockets.get("one")!;
  const event = { ...chat };
  socket.emit("CHAT", event);
  socket.emit("CHAT", JSON.stringify(event));
  socket.emit("CHAT", { ...event, senderChannelId: "another" });
  socket.emit("CHAT", { ...event, content: "!투표 2" });
  for (let i = 0; i < 100 && !writes.some(w => w.p_choice); i++) await delay(5);
  assert.equal(writes.filter(w => w.p_book_id === a).length, 2);
  assert.equal(writes.at(-1)?.p_choice, 2);
});
