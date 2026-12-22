import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import test from "node:test";
import {
  ChzzkApiError,
  createChzzkAuthorizationAttempt,
  createChzzkReadApi,
  verifyChzzkChatPermission,
} from "../src/server/chzzkApi";

const app = {
  clientId: "fixture-app",
  clientSecret: "fixture-secret",
  redirectUri: "http://localhost:43617/chzzk/callback",
};

const ok = (content: object) => Response.json({ code: 200, message: null, content });
const errorAt = (stage: string, status: number) => (error: unknown) =>
  error instanceof ChzzkApiError && error.stage === stage && error.status === status;

function callbackFor(attempt: { url: string }) {
  const start = new URL(attempt.url);
  const callback = new URL(app.redirectUri);
  callback.searchParams.set("state", start.searchParams.get("state") ?? "");
  callback.searchParams.set("code", "fixture-code");
  return callback;
}

test("CHZZK exchanges an authorization code once and only at the official token endpoint", async () => {
  let calls = 0;
  const attempt = createChzzkAuthorizationAttempt(app, async (url, init) => {
    calls += 1;
    assert.equal(url, "https://openapi.chzzk.naver.com/auth/v1/token");
    assert.equal(init?.method, "POST");
    assert.equal(init?.redirect, "error");
    assert.deepEqual(JSON.parse(String(init?.body)), {
      clientId: app.clientId,
      clientSecret: app.clientSecret,
      grantType: "authorization_code",
      state: callback.searchParams.get("state"),
      code: "fixture-code",
    });
    return ok({ accessToken: "fixture-token", refreshToken: "unused" });
  });
  const callback = callbackFor(attempt);
  const start = new URL(attempt.url);
  assert.equal(start.origin + start.pathname, "https://chzzk.naver.com/account-interlock");
  assert.equal(start.searchParams.get("redirectUri"), app.redirectUri);
  assert.match(start.searchParams.get("state") ?? "", /^[0-9a-f]{64}$/u);
  assert.ok(!attempt.url.includes(app.clientSecret));

  const duplicate = new URL(callback);
  duplicate.searchParams.append("state", "another-state");
  await assert.rejects(attempt.finish(duplicate), errorAt("callback", 400));
  const wrongOrigin = new URL(callback);
  wrongOrigin.hostname = "invalid.example";
  await assert.rejects(attempt.finish(wrongOrigin), errorAt("callback", 400));
  assert.equal(await attempt.finish(callback), "fixture-token");
  await assert.rejects(attempt.finish(callback), errorAt("callback", 400));
  assert.equal(calls, 1);
});

test("CHZZK expired and denied callbacks cannot exchange a code", async () => {
  let now = 0;
  const fetchNever: typeof fetch = async () => assert.fail("Unexpected token request");
  const expired = createChzzkAuthorizationAttempt(app, fetchNever, () => now);
  now = 600_000;
  await assert.rejects(expired.finish(callbackFor(expired)), errorAt("callback", 400));

  const denied = createChzzkAuthorizationAttempt(app, fetchNever);
  const deniedCallback = callbackFor(denied);
  deniedCallback.searchParams.delete("code");
  deniedCallback.searchParams.set("error", "access_denied");
  await assert.rejects(denied.finish(deniedCallback), errorAt("callback", 403));
  await assert.rejects(denied.finish(callbackFor(denied)), errorAt("callback", 400));
});

test("CHZZK rejects a session URL outside the official chat host", async () => {
  const api = createChzzkReadApi("fixture-token", async () =>
    ok({ url: "https://nchat.naver.com.invalid.example/?auth=fixture" }),
  );
  await assert.rejects(api.createChatSession(), errorAt("session", 502));
});

for (const expected of ["own-channel", "other-channel", "permission-denied"]) {
  test(`CHZZK read permission verifies the actual subscribed channel (${expected})`, async () => {
    const socket = new EventEmitter();
    let closed = false;
    const probe = Object.assign(socket, {
      close() {
        closed = true;
        socket.emit("disconnect");
      },
    });
    const endpoints: string[] = [];
    const api = createChzzkReadApi("fixture-token", async (url, init) => {
      const { origin, pathname, searchParams } = new URL(String(url));
      assert.equal(origin, "https://openapi.chzzk.naver.com");
      assert.equal(new Headers(init?.headers).get("Authorization"), "Bearer fixture-token");
      endpoints.push(pathname);
      switch (pathname) {
        case "/open/v1/users/me":
          return ok({ channelId: "own-channel" });
        case "/open/v1/sessions/auth":
          return ok({ url: "https://ssio08.nchat.naver.com:443?auth=fixture" });
        case "/open/v1/sessions/events/subscribe/chat":
          assert.equal(init?.method, "POST");
          assert.equal(searchParams.get("sessionKey"), "fixture-session");
          assert.equal(init?.body, undefined);
          if (expected === "permission-denied") {
            return Response.json({ message: "Private upstream context" }, { status: 403 });
          }
          socket.emit("SYSTEM", { type: "subscribed", data: { eventType: "CHAT", channelId: expected } });
          return new Response(null, { status: 204 });
        default:
          assert.fail(`Unexpected CHZZK API endpoint ${pathname}`);
      }
    });
    const result = verifyChzzkChatPermission(api, (url) => {
      assert.equal(url.hostname, "ssio08.nchat.naver.com");
      queueMicrotask(() => socket.emit("SYSTEM", JSON.stringify({
        type: "connected", data: { sessionKey: "fixture-session" },
      })));
      return probe;
    });
    if (expected === "own-channel") {
      assert.deepEqual(await result, { channelId: "own-channel" });
    } else {
      await assert.rejects(result, errorAt("chat", 403));
    }
    assert.deepEqual(endpoints, [
      "/open/v1/users/me", "/open/v1/sessions/auth", "/open/v1/sessions/events/subscribe/chat",
    ]);
    assert.ok(closed);
    assert.equal(socket.listenerCount("SYSTEM"), 0);
  });
}
