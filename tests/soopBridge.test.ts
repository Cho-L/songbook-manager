import test from "node:test";
import assert from "node:assert/strict";
import { SoopBridge } from "../src/server/soopBridge";

const a = "10000000-0000-4000-8000-00000000000a";
const b = "10000000-0000-4000-8000-00000000000b";
const origin = "https://book.example";
const env = {
  SOOP_SITE_ORIGIN: origin, SOOP_CLIENT_ID: "client", SOOP_CLIENT_SECRET: "private",
  SUPABASE_URL: "https://db.example", SUPABASE_SERVICE_ROLE_KEY: "service",
};

function fixture(config = env) {
  const writes: Record<string, unknown>[] = [];
  const started = Promise.withResolvers<void>();
  let gate = Promise.resolve();
  const bridge = new SoopBridge({}, config, async (input, init) => {
    assert.equal(init?.redirect, "manual");
    const url = new URL(String(input));
    if (url.href === "https://openapi.sooplive.com/auth/token") {
      assert.equal(init?.method, "POST");
      const form = new URLSearchParams(String(init.body));
      assert.equal(form.get("client_id"), env.SOOP_CLIENT_ID);
      assert.equal(form.get("client_secret"), env.SOOP_CLIENT_SECRET);
      assert.equal(form.get("grant_type"), "authorization_code");
      if (form.get("code") === "expired") return new Response("private", { status: 400 });
      return Response.json({ access_token: "access", refresh_token: "private", expires_in: "86400" });
    }
    assert.equal(url.origin, env.SUPABASE_URL);
    switch (url.pathname) {
      case "/auth/v1/user": return Response.json({ id: new Headers(init.headers).get("Authorization")?.slice(7) });
      case "/rest/v1/songs": {
        started.resolve();
        await gate;
        const book = url.searchParams.get("owner_id")?.slice(3);
        return Response.json(url.searchParams.get("offset") === "0"
          ? [{ owner_id: book, id: book, updated_at: "2026-12-01T00:00:00Z", title: "밤편지", artist: "아이유" }] : []);
      }
      case "/rest/v1/rpc/submit_verified_chat_song_request":
        writes.push(JSON.parse(String(init.body)));
        return Response.json({ ok: true, id: "request", status: "approved" });
      default: throw new Error("Unexpected request");
    }
  });
  function post(action: string, data: object = {}, book = a, user = book, site = origin) {
    return bridge.fetch(new Request(origin + "/api/soop/" + action + "?book=" + book, {
      method: "POST", headers: { Origin: site, Authorization: "Bearer " + user },
      body: JSON.stringify(data),
    }));
  }
  async function control(action: string, data: object = {}, book = a) {
    const result = await post(action, data, book);
    assert.equal(result.status, 200);
    assert.equal(result.headers.get("Cache-Control"), "no-store");
    return result.json();
  }
  async function bind(book = a, channelId = "host") {
    const { connectionId } = await control("exchange", { code: "ok" }, book);
    return control("bind", { connectionId, channelId }, book);
  }
  return { post, control, bind, writes, started: started.promise, pause: (p: Promise<void>) => { gate = p; } };
}

test("SOOP requires configuration, same origin, bounded JSON and authenticated book owner", async () => {
  assert.equal((await fixture({ ...env, SOOP_CLIENT_SECRET: "" }).post("config")).status, 503);
  const { post, control } = fixture();
  assert.equal((await post("config", {}, a, b)).status, 403);
  assert.equal((await post("exchange", {}, a, a, "https://outside.example")).status, 403);
  assert.equal((await post("exchange", { code: "가".repeat(1500) })).status, 413);
  assert.deepEqual(await control("config"), { clientId: "client" });
  const login = await control("exchange", { code: "login" });
  assert.deepEqual(login, { connectionId: login.connectionId, accessToken: "access" });
  const failed = await post("exchange", { code: "expired" });
  assert.equal(failed.status, 502);
  assert.deepEqual(await failed.json(), {});
  await control("heartbeat", { connectionId: login.connectionId });
});

test("SOOP channel exclusivity, replacement and old tab isolation", async () => {
  const { post, control, bind } = fixture();
  const old = await bind();
  const { connectionId } = await control("exchange", { code: "other" }, b);
  const taken = await post("bind", { connectionId, channelId: " HOST " }, b);
  assert.equal(taken.status, 409);
  assert.equal((await taken.json()).error, "taken");
  assert.equal((await post("disconnect", old, b)).status, 409);
  const replacement = await bind(a, "different");
  assert.equal((await post("disconnect", old)).status, 409);
  await control("bind", { connectionId, channelId: "host" }, b);
  await control("disconnect", replacement);
  assert.equal((await post("heartbeat", replacement)).status, 409);
});

const event = () => ({ senderId: "viewer", nickname: "팬", message: "!신청 밤편지", receivedAt: Date.now() });

test("SOOP defaults off, rejects stale events and writes only to the owner's book", async () => {
  const { post, control, bind, writes } = fixture();
  const off = await bind();
  assert.equal((await post("submit", { ...off, ...event() })).status, 409);
  const on = await control("enable", off);
  assert.equal((await post("disable", off)).status, 409);
  assert.equal((await control("submit", { ...on, ...event(), receivedAt: Date.now() - 121000 })).code, "stale_message");
  assert.equal((await control("submit", { ...on, ...event(), receivedAt: Date.now() + 31000 })).code, "stale_message");
  const input = { ...on, ...event(), channelId: "other", bookId: b };
  assert.deepEqual(await control("submit", input), { kind: "approved" });
  assert.equal(writes.length, 1);
  assert.equal(writes[0].p_book_id, a);
  assert.equal(writes[0].p_source, "soop");
  assert.equal(writes[0].p_message_time, input.receivedAt);
});

test("SOOP disable and re-enable invalidate in-flight song lookups", async () => {
  const { post, control, bind, started, pause, writes } = fixture();
  const on = await control("enable", await bind());
  const gate = Promise.withResolvers<void>();
  pause(gate.promise);
  const pending = post("submit", { ...on, ...event() });
  await started;
  await control("enable", await control("disable", on));
  gate.resolve();
  assert.equal((await pending).status, 409);
  assert.deepEqual(writes, []);
});

test("SOOP heartbeats extend idle expiry, release abandoned channels and never extend past 12 hours", async (t) => {
  let time = Date.now();
  t.mock.method(Date, "now", () => time);
  const { post, control, bind } = fixture();
  const first = await bind();
  time += 170000;
  await control("heartbeat", first);
  time += 170000;
  await control("heartbeat", first);
  time += 180000;
  const next = await bind(b);
  assert.equal((await post("heartbeat", first)).status, 409);
  for (let i = 1; i < 288; i++) {
    time += 150000;
    await control("heartbeat", next, b);
  }
  time += 150000;
  assert.equal((await post("heartbeat", next, b)).status, 409);
});

test("SOOP rejects a delayed message from before re-enable even with a fresh connection ID", async (t) => {
  let time = Date.now();
  t.mock.method(Date, "now", () => time);
  const { control, bind, writes } = fixture();
  const on = await control("enable", await bind());
  const previous = event();
  const off = await control("disable", on);
  time += 1000;
  const next = await control("enable", off);
  assert.deepEqual(await control("submit", { ...next, ...previous }), { kind: "rejected", code: "stale_message" });
  assert.deepEqual(writes, []);
  assert.deepEqual(await control("submit", { ...next, ...event() }), { kind: "approved" });
});

test("temporary account service failure is not a permission revocation",async()=>{
  for(const status of [429,503,401,403]){
    const bridge=new SoopBridge({},env,async()=>new Response(null,{status}));
    const result=await bridge.fetch(new Request(origin+"/api/soop/heartbeat?book="+a,{
      method:"POST",headers:{Origin:origin,Authorization:"Bearer fixture","Content-Type":"application/json"},
      body:JSON.stringify({connectionId:"fixture"}),
    }));
    assert.equal(result.status,status===429||status>=500 ? 502:403);
  }
});
