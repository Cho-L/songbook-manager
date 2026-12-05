import { test } from "node:test";
import assert from "node:assert/strict";
import { clearConcertRecovery, readConcertRecovery, recordConcertRecovery } from "../src/utils/concertRecovery";

test("a rejected handoff restores the prior recovery record without erasing newer attempts", (context) => {
  const previousStorage = Object.getOwnPropertyDescriptor(globalThis, "localStorage");
  const memory = new Map<string, string>();
  Object.defineProperty(globalThis, "localStorage", {
    configurable: true,
    value: {
      getItem: (key: string) => memory.get(key) ?? null,
      setItem: (key: string, value: string) => { memory.set(key, value); },
      removeItem: (key: string) => { memory.delete(key); },
    },
  });
  context.after(() => {
    if (previousStorage) Object.defineProperty(globalThis, "localStorage", previousStorage);
    else Reflect.deleteProperty(globalThis, "localStorage");
  });

  const details = { playlistId: "list", requestId: "first", songId: "song-x", nextSongId: "song-b" };
  const first = recordConcertRecovery("book", details);
  assert.ok(first);
  const second = recordConcertRecovery("book", { ...details, requestId: "second" });
  assert.ok(second);

  clearConcertRecovery("book", first.id);
  assert.equal(readConcertRecovery("book")?.requestId, "second");
  assert.equal(readConcertRecovery("other-book"), null);

  clearConcertRecovery("book", second.id, second.previous);
  assert.equal(readConcertRecovery("book")?.id, first.id);
  assert.equal(readConcertRecovery("book")?.nextSongId, "song-b");
  clearConcertRecovery("book", first.id);
  assert.equal(readConcertRecovery("book"), null);
});
