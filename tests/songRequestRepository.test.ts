import { test } from "node:test";
import assert from "node:assert/strict";
import { getAdminRequestRepository, getPublicRequestClient, getBroadcastQueue, RequestConflictError } from "../src/services/songRequestRepository";

test("guarded concert transitions cannot take another book, changed song, or active request", async (context) => {
  const originalStorage = Object.getOwnPropertyDescriptor(globalThis, "localStorage");
  const storage = new Map<string, string>();
  Object.defineProperty(globalThis, "localStorage", {
    configurable: true,
    value: {
      get length() { return storage.size; },
      key: (index: number) => [...storage.keys()][index] ?? null,
      getItem: (key: string) => storage.get(key) ?? null,
      setItem: (key: string, value: string) => { storage.set(key, value); },
    },
  });
  context.after(() => {
    if (originalStorage) Object.defineProperty(globalThis, "localStorage", originalStorage);
    else Reflect.deleteProperty(globalThis, "localStorage");
  });
  const fixture = { requesterName: "owner-only", title: "song", artist: "artist", bookId: "book-a", songId: "song-x", id: "request-x", status: "approved" };
  storage.set("songbook:song-requests:book-a", JSON.stringify([
    fixture,
    { ...fixture, id: "request-y", songId: "song-y", status: "playing" },
  ]));
  const repo = getAdminRequestRepository();
  const publicData = await getPublicRequestClient().getQueue("book-a");
  assert.deepEqual(Object.keys(publicData.queue[0]).sort(), ["artist","songId","status","title"]);
  const named = await getBroadcastQueue("book-a", new AbortController().signal);
  assert.equal(named[0].requesterName, "owner-only");
  const guard = { bookId: "book-a", songId: "song-x", from: "approved" as const };
  await assert.rejects(repo.setStatus("request-x", "playing", { ...guard, bookId: "another-book" }), RequestConflictError);
  await assert.rejects(repo.setStatus("request-x", "playing", { ...guard, songId: "another-song" }), RequestConflictError);
  await assert.rejects(repo.setStatus("request-x", "playing", guard), RequestConflictError);
  assert.equal((await repo.get("request-y"))?.status, "playing");

  await repo.setStatus("request-y", "done");
  const firstPlayback = await repo.setStatus("request-x", "playing", guard);
  assert.ok(firstPlayback);
  await assert.rejects(repo.setStatus("request-x", "playing", guard), RequestConflictError);
  const playing = { ...guard, from: "playing" as const, updatedAt: firstPlayback };
  const active = { bookId: "book-a", playing: "request-x", approved: [] };
  const waiting = { bookId: "book-a", playing: null, approved: ["request-x"] };
  await assert.rejects(repo.skip(waiting, "request-x"), RequestConflictError);
  await repo.skip(active, "request-x");
  await assert.rejects(repo.startPlaying(active, "request-x"), RequestConflictError);
  await assert.rejects(repo.reorder(waiting, ["unknown"]), RequestConflictError);
  await repo.startPlaying(waiting, "request-x");
  const restarted = await repo.get("request-x");
  assert.ok(restarted?.updatedAt);
  assert.notEqual(restarted.updatedAt, firstPlayback);
  await assert.rejects(repo.setStatus("request-x", "done", playing), RequestConflictError);
  await assert.rejects(repo.setStatus("request-x", "approved", playing), RequestConflictError);
  assert.equal((await repo.get("request-x"))?.status, "playing");
  await repo.setStatus("request-x", "approved", { ...playing, updatedAt: restarted.updatedAt });
  assert.equal((await repo.get("request-x"))?.status, "approved");
});
