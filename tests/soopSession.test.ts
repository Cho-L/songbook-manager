import assert from "node:assert/strict";
import test, { type TestContext } from "node:test";
import { registerHooks } from "node:module";
import type { SoopState } from "../src/services/soopSession";

// Replace Vite's worker asset and the auth client, leaving the browser session
// and actual HTTP request construction under test.
const hooks = registerHooks({
  resolve(specifier, context, next) {
    if (specifier === "./soopFrame.ts?worker&url" || specifier === "./supabaseClient" || specifier === "./authService") {
      const source = specifier.includes("worker") ? 'export default "/frame.js"' : specifier === "./authService" ?
        'export const authService = { onAuthStateChange: callback => { window.signIn = callback; return () => {}; } }' :
        'export const supabase = { auth: { getSession: () => window.auth() } }';
      return { shortCircuit: true, url: "data:text/javascript," + encodeURIComponent(source) };
    }
    return next(specifier, context);
  },
});
const { startSoop } = await import("../src/services/soopSession");
const { soopConnection } = await import("../src/services/soopConnection");
hooks.deregister();

const flush = () => new Promise<void>(resolve => setImmediate(resolve));
function fixture(t: TestContext) {
  const popup = { close() {} };
  const frame = { contentWindow: {}, sandbox: { add() {} }, remove() {} };
  const port = { onmessage: null as null | ((event: { data: object }) => void), close() {}, postMessage() {} };
  const origin = "https://example.test";
  const session = { data: { session: { user: { id: "owner" }, access_token: "test" } } };
  const browser = Object.assign(new EventTarget(), {
    open: () => popup, setInterval, setTimeout, auth: async () => session,
  });
  const document = Object.assign(new EventTarget(), {
    visibilityState: "visible", createElement: () => frame, body: { append() {} },
  });
  t.after(() => client.close());
  for (const [name, value] of Object.entries({ window: browser, document, location: { origin } })) {
    const previous = Object.getOwnPropertyDescriptor(globalThis, name);
    Object.defineProperty(globalThis, name, { configurable: true, value });
    t.after(() => {
      if (previous) Object.defineProperty(globalThis, name, previous);
      else Reflect.deleteProperty(globalThis, name);
    });
  }
  const calls: string[] = [];
  const replies = new Map<string, () => Promise<Response>>();
  t.mock.method(globalThis, "fetch", async (url: string, options: RequestInit) => {
    const action = new URL(url, origin).pathname.split("/").pop()!;
    calls.push(action);
    if (action === "disconnect") assert.equal(options.keepalive, true);
    return replies.get(action)?.() ?? Response.json({ connectionId: String(calls.length), accessToken: "token" });
  });
  let state: SoopState = {};
  let queued = 0;
  const client = startSoop("owner", "app", next => { state = next; }, () => { queued++; })!;
  const send = (source: object, data: unknown, ports: object[] = []) => {
    browser.dispatchEvent(Object.assign(new Event("message"), { source, data, ports, origin }));
  };
  const login = () => send(popup, { type: "soop-code", code: "ok" });
  async function bind() {
    login();
    await flush();
    send(frame.contentWindow, "soop-sdk-port", [port]);
    port.onmessage!({ data: { type: "ready", channelId: "host" } });
    await flush();
  }
  async function enable() {
    await bind();
    assert.equal(state.channelId, "host");
    await client.toggle();
    assert.equal(state.enabled, true);
  }
  const submit = (receivedAt = Date.now(), message = "!신청 별") => port.onmessage?.({ data: { type: "request",
    request: { senderId: "viewer", nickname: "viewer", message, receivedAt } } });
  const resume = () => document.dispatchEvent(new Event("visibilitychange"));
  const sdk = (type: string, channelId = "host") => port.onmessage?.({ data: { type, channelId } });
  return { bind, sdk, queued: () => queued, calls, replies, client, browser, session, login, enable, submit, resume, state: () => state };
}

test("SOOP cancels an exchange waiting on an auth lock when the tab closes", async t => {
  const f = fixture(t);
  const auth = Promise.withResolvers<typeof f.session>();
  f.browser.auth = () => auth.promise;
  f.login();
  f.browser.dispatchEvent(new Event("pagehide"));
  auth.resolve(f.session);
  await flush();
  assert.deepEqual(f.calls, []);
});

test("SOOP resumed tab expires before queued messages and does not heartbeat", async t => {
  const f = fixture(t);
  await f.enable();
  const later = Date.now() + 180000;
  t.mock.method(Date, "now", () => later);
  f.submit();
  f.resume();
  await flush();
  assert.match(f.state().notice!, /만료/);
  assert.deepEqual(f.calls, ["exchange", "bind", "enable", "disconnect"]);
});

test("SOOP retries transient heartbeat failure, coalesces resume and closes on stale generation", async t => {
  const f = fixture(t);
  await f.enable();
  f.replies.set("heartbeat", async () => new Response(null, { status: 503 }));
  f.resume();
  f.resume();
  await flush();
  assert.equal(f.calls.filter(action => action === "heartbeat").length, 1);
  assert.equal(f.state().enabled, true);
  assert.equal(f.state().checking, true);
  f.replies.delete("heartbeat");
  f.resume();
  await flush();
  assert.match(f.state().notice!, /확인했어요/);
  assert.equal(f.state().checking, false);
  f.replies.set("heartbeat", async () => Response.json({}, { status: 409 }));
  f.resume();
  await flush();
  assert.equal(f.state().channelId, undefined);
  assert.equal(f.calls.at(-1), "disconnect");
});

test("SOOP ignores stale heartbeat and submit replies after re-enabling", async t => {
  const f = fixture(t);
  await f.enable();
  const heartbeat = Promise.withResolvers<Response>();
  const submit = Promise.withResolvers<Response>();
  f.replies.set("heartbeat", () => heartbeat.promise);
  f.replies.set("submit", () => submit.promise);
  const then = Date.now();
  f.resume();
  f.submit();
  await flush();
  assert.ok(f.calls.includes("heartbeat") && f.calls.includes("submit"));
  await f.client.toggle();
  t.mock.method(Date, "now", () => then + 1000);
  await f.client.toggle();
  heartbeat.resolve(Response.json({}, { status: 409 }));
  submit.resolve(Response.json({ kind: "pending" }));
  f.submit(then);
  await flush();
  assert.equal(f.calls.filter(action => action === "submit").length, 1);
  assert.deepEqual(f.state(), { channelId: "host", enabled: true });
});

test("SOOP ignores out-of-order feedback and does not replay uncertain submissions", async t => {
  const f = fixture(t);
  await f.enable();
  const older = Promise.withResolvers<Response>();
  f.replies.set("submit", () => older.promise);
  f.submit();
  await flush();
  f.replies.set("submit", async () => Response.json({ kind: "not-found" }));
  f.submit(Date.now(), "!신청 다른 곡");
  await flush();
  older.resolve(Response.json({ kind: "approved" }));
  await flush();
  assert.equal(f.queued(), 1);
  assert.match(f.state().lastResult!, /찾지 못했어요/);
  f.replies.set("submit", async () => { throw new TypeError("network failure"); });
  f.submit();
  await flush();
  assert.match(f.state().lastResult!, /재생 대기열과 확인 대기/);
  assert.equal(f.state().enabled, true);
  assert.equal(f.calls.filter(action => action === "submit").length, 3);
});

test("SOOP refreshes the queue on direct approval and leaves legacy submissions pending", async t => {
  const f = fixture(t);
  await f.enable();
  for (const kind of ["approved", "pending"]) {
    f.replies.set("submit", async () => Response.json({ kind }));
    f.submit();
    await flush();
    assert.equal(f.queued(), 1);
    assert.match(f.state().lastResult!, kind === "approved" ? /재생 대기열에 바로/ : /확인 대기/);
  }
});

test("SOOP connection outlives the screen that opened it and ends when the account changes", async t => {
  const f = fixture(t);
  const seen: unknown[] = [];
  const leaveScreen = soopConnection.subscribe(() => seen.push(soopConnection.get().state));
  soopConnection.connect("owner", "app");
  leaveScreen();
  assert.equal(seen.length, 1);
  f.login();
  await flush();
  assert.match(soopConnection.get().state.notice!, /채팅방을 확인/);
  const browser = f.browser as unknown as { signIn: (user: string | null) => void };
  browser.signIn("owner");
  assert.equal(soopConnection.get().book, "owner");
  browser.signIn(null);
  assert.deepEqual(soopConnection.get(), { book: "", clientId: "", state: {} });
  await flush();
  assert.ok(f.calls.includes("disconnect"));
});

test("SOOP survives repeated transient status failures until confirmation or lease expiry", async t=>{
  const f = fixture(t);
  await f.enable();
  f.replies.set("heartbeat",async()=>new Response(null,{status:503}));
  f.resume();
  await flush();
  f.browser.dispatchEvent(new Event("online"));
  await flush();
  assert.equal(f.state().checking,true);
  assert.equal(f.state().enabled,true);
  assert.equal(f.calls.includes("disconnect"),false);
  f.replies.delete("heartbeat");
  f.resume();
  await flush();
  assert.equal(f.state().checking,false);
  assert.equal(f.calls.includes("submit"),false);
});

test("SOOP discards an old heartbeat after offline and checks only once on reconnect", async t => {
  const f = fixture(t);
  await f.enable();
  const old = Promise.withResolvers<Response>();
  const fresh = Promise.withResolvers<Response>();
  f.replies.set("heartbeat", () => old.promise);
  f.resume();
  await flush();
  f.browser.dispatchEvent(new Event("offline"));
  assert.equal(f.state().offline, true);
  assert.equal(f.state().checking, true);
  f.submit();
  f.resume();
  await f.client.toggle();
  await flush();
  assert.deepEqual(f.calls, ["exchange", "bind", "enable", "heartbeat"]);
  f.replies.set("heartbeat", () => fresh.promise);
  f.browser.dispatchEvent(new Event("online"));
  f.resume();
  await flush();
  old.resolve(Response.json({}));
  await flush();
  assert.equal(f.state().checking, true);
  assert.equal(f.state().offline, false);
  fresh.resolve(Response.json({}));
  await flush();
  assert.equal(f.state().checking, false);
  assert.equal(f.state().enabled, true);
  assert.deepEqual(f.calls.slice(3), ["heartbeat", "heartbeat"]);
});

test("SOOP loss while binding cannot leave a disconnected room looking ready", async t => {
  const f = fixture(t);
  const bind = Promise.withResolvers<Response>();
  f.replies.set("bind", () => bind.promise);
  await f.bind();
  f.sdk("recovering");
  bind.resolve(Response.json({}));
  await flush();
  assert.equal(f.state().checking, true);
  await f.client.toggle();
  assert.ok(!f.calls.includes("enable"));
  f.sdk("restored");
  await flush();
  assert.equal(f.state().checking, false);
  await f.client.toggle();
  assert.equal(f.state().enabled, true);
});

test("SOOP restoration requires a fresh heartbeat even if another probe was in flight", async t => {
  const f = fixture(t);
  await f.enable();
  const old = Promise.withResolvers<Response>();
  const fresh = Promise.withResolvers<Response>();
  f.replies.set("heartbeat", () => old.promise);
  f.resume();
  await flush();
  f.sdk("recovering");
  f.replies.set("heartbeat", () => fresh.promise);
  f.sdk("restored");
  await flush();
  old.resolve(Response.json({}));
  await flush();
  assert.equal(f.state().checking, true);
  assert.equal(f.calls.filter(a => a === "heartbeat").length, 2);
  assert.match(f.state().lastResult!, /대기열을 확인/);
  fresh.resolve(Response.json({}));
  await flush();
  assert.equal(f.state().checking, false);
  assert.equal(f.state().enabled, true);
});

test("SOOP drops a submit waiting for auth across a disconnect and reconnect", async t => {
  const f = fixture(t);
  await f.enable();
  const auth = Promise.withResolvers<typeof f.session>();
  f.browser.auth = () => auth.promise;
  f.submit();
  f.browser.dispatchEvent(new Event("offline"));
  f.browser.dispatchEvent(new Event("online"));
  auth.resolve(f.session);
  await flush();
  assert.ok(!f.calls.includes("submit"));
  assert.equal(f.state().channelId, "host");
  f.submit();
  await flush();
  assert.equal(f.calls.filter(action => action === "submit").length, 1);
});

test("SOOP can stop intake during recovery but cannot enable until verified", async t => {
  const f = fixture(t);
  await f.enable();
  f.sdk("recovering");
  f.submit();
  await f.client.toggle();
  assert.equal(f.state().enabled, false);
  assert.equal(f.state().recovering, true);
  await f.client.toggle();
  assert.equal(f.calls.at(-1), "disable");
  const fresh = Promise.withResolvers<Response>();
  f.replies.set("heartbeat", () => fresh.promise);
  f.sdk("restored");
  await flush();
  assert.equal(f.state().recovering, false);
  assert.equal(f.state().checking, true);
  await f.client.toggle();
  assert.equal(f.calls.at(-1), "heartbeat");
  fresh.resolve(Response.json({}));
  await flush();
  assert.equal(f.state().checking, false);
  await f.client.toggle();
  assert.equal(f.state().enabled, true);
  assert.equal(f.calls.includes("submit"), false);
});

test("SOOP rejects another room even if binding is still pending", async t => {
  const f = fixture(t);
  const bind = Promise.withResolvers<Response>();
  f.replies.set("bind", () => bind.promise);
  await f.bind();
  f.sdk("recovering");
  f.sdk("restored", "different");
  bind.resolve(Response.json({}));
  await flush();
  assert.equal(f.state().channelId, undefined);
  assert.equal(f.calls.at(-1), "disconnect");
});

test("SOOP ignores buffered pre-offline events after recovery and replaces old success feedback", async t => {
  const f = fixture(t);
  await f.enable();
  const before = Date.now();
  f.replies.set("submit", async () => Response.json({ kind: "approved" }));
  f.submit(before);
  await flush();
  assert.equal(f.queued(), 1);
  f.browser.dispatchEvent(new Event("offline"));
  t.mock.method(Date, "now", () => before + 5000);
  f.browser.dispatchEvent(new Event("online"));
  await flush();
  f.submit(before + 1000);
  await flush();
  assert.equal(f.queued(), 1);
  assert.match(f.state().lastResult!, /대기열을 확인/);
  f.submit();
  await flush();
  assert.equal(f.queued(), 2);
  assert.match(f.state().lastResult!, /추가했어요/);
});

test("SOOP coalesces simultaneous copies but allows a later command from the same viewer", async t => {
  const f = fixture(t);
  await f.enable();
  const at = Date.now();
  f.submit(at);
  f.submit(at);
  f.submit(at + 1);
  await flush();
  assert.equal(f.calls.filter(action => action === "submit").length, 2);
});
