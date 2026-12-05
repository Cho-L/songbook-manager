import { test } from "node:test";
import assert from "node:assert/strict";
import { clearConcertRecovery, readConcertRecovery, recordConcertRecovery } from "../src/utils/concertRecovery";

test("one tab cannot erase or restore another tab's recovery record", (context) => {
  const previousStorage = Object.getOwnPropertyDescriptor(globalThis, "localStorage");
  const memory: Record<string, string> = {};
  Object.defineProperty(globalThis, "localStorage", {
    configurable: true,
    value: Object.defineProperties(memory, {
      getItem: { value: (key: string) => memory[key] ?? null },
      setItem: { value: (key: string, value: string) => { memory[key] = value; } },
      removeItem: { value: (key: string) => { delete memory[key]; } },
    }),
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

  clearConcertRecovery("book", first);
  assert.equal(readConcertRecovery("book")?.requestId, "second");
  assert.equal(readConcertRecovery("other-book"), null);
  clearConcertRecovery("book", second);
  assert.equal(readConcertRecovery("book"), null);

  const third = recordConcertRecovery("book", details);
  const fourth = recordConcertRecovery("book", { ...details, requestId: "fourth" });
  clearConcertRecovery("book", fourth);
  assert.equal(readConcertRecovery("book")?.id, third);
  assert.equal(readConcertRecovery("book")?.nextSongId, "song-b");
});
