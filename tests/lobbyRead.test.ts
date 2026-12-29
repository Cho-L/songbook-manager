import { test } from "node:test";
import assert from "node:assert/strict";
import { LobbyReadError, readLobby } from "../src/utils/lobbyRead.ts";

test("retry transient reads and report only the stage, status and attempt", async t => {
  const log = t.mock.method(console, "warn", () => {});
  const statuses = [503, 0];
  let retries = 0;
  const result = await readLobby("directory", async () => {
    const status = statuses.shift();
    if (status !== undefined) throw new LobbyReadError(status);
    return ["ok"];
  }, new AbortController().signal, () => retries++, [0, 0]);
  assert.deepEqual(result, ["ok"]);
  assert.equal(retries, 2);
  assert.deepEqual(log.mock.calls.map(c => c.arguments), [
    ["[lobby]", { stage: "directory", status: 503, attempt: 1 }],
    ["[lobby]", { stage: "directory", status: 0, attempt: 2 }],
  ]);
});

test("visibility failure stays closed and has a bounded retry count", async t => {
  t.mock.method(console, "warn", () => {});
  for (const status of [400, 401, 403, 429, 503]) {
    let attempts = 0;
    await assert.rejects(readLobby("visibility", async () => {
      attempts++;
      throw new LobbyReadError(status);
    }, new AbortController().signal, () => {}, [0, 0]), {status});
    assert.equal(attempts, status === 503 ? 3 : 1);
  }
});

test("abort on navigation without retrying or logging a failure", async t => {
  const log = t.mock.method(console, "warn", () => {});
  const parent = new AbortController();
  await assert.rejects(readLobby("directory", async signal => {
    parent.abort();
    signal.throwIfAborted();
  }, parent.signal, () => assert.fail()), {name: "AbortError"});
  assert.equal(log.mock.callCount(), 0);
});

test("translate a timed out fetch into a timeout notice", async t => {
  t.mock.method(console, "warn", () => {});
  await assert.rejects(readLobby("directory", signal => new Promise((_, reject) => {
    signal.addEventListener("abort", () => reject(new LobbyReadError(0)));
  }), new AbortController().signal, () => assert.fail(), [], 5), {status: 408});
});
