import { test } from "node:test";
import assert from "node:assert/strict";
import { getAdminRequestRepository, RequestConflictError } from "../src/services/songRequestRepository";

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
  const fixture = { bookId: "book-a", songId: "song-x", id: "request-x", status: "approved" };
  storage.set("songbook:song-requests:book-a", JSON.stringify([
    fixture,
    { ...fixture, id: "request-y", songId: "song-y", status: "playing" },
  ]));
  const repo = getAdminRequestRepository();
  const guard = { bookId: "book-a", songId: "song-x", from: "approved" as const };
  await assert.rejects(repo.setStatus("request-x", "playing", { ...guard, bookId: "another-book" }), RequestConflictError);
  await assert.rejects(repo.setStatus("request-x", "playing", { ...guard, songId: "another-song" }), RequestConflictError);
  await assert.rejects(repo.setStatus("request-x", "playing", guard), RequestConflictError);
  assert.equal((await repo.get("request-y"))?.status, "playing");

  await repo.setStatus("request-y", "done");
  await repo.setStatus("request-x", "playing", guard);
  await assert.rejects(repo.setStatus("request-x", "playing", guard), RequestConflictError);
  await repo.setStatus("request-x", "approved", { ...guard, from: "playing" });
  assert.equal((await repo.get("request-x"))?.status, "approved");
});
