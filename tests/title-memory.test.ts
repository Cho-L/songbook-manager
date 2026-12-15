import test from "node:test";
import assert from "node:assert/strict";
import { canRememberTitle, rememberedTitle, setRememberedTitle, titleMemoryKey } from "../src/lyrics/titleMemory";
import { isExpired } from "../src/lyrics/cache";
import { LYRICS_SEARCH_REVISION, type SyncEntry } from "../src/lyrics/types";

const song = { ownerId: "book", title: "여름의 조각", artist: "가수", artistAliases: ["Artist"] };
const candidate = { title: "夏のかけら", artist: "Artist", id: "a", source: "test", confidence: 1,
  artistSimilarity: 1, titleSimilarity: 1, versionMismatch: false };

test("remember only an original recording with the same artist or a known spelling", () => {
  assert.ok(canRememberTitle(song, candidate));
  for (const override of [{ artist: "Other" }, { artist: "" }, { title: song.title }, { title: "夏のかけら (Live)" },
    { title: "Cover 夏のかけら" }, { versionMismatch: true }, { instrumental: true }, { confirmationOnly: true }])
    assert.ok(!canRememberTitle(song, { ...candidate, ...override }));
  assert.ok(!canRememberTitle({ ...song, title: "여름의 조각 (MR)" }, candidate));
  assert.ok(!canRememberTitle({ ...song, titleAliases: [candidate.title] }, candidate));
});

test("book, artist and title scope memory, which can be cleared without other keys", () => {
  const data = new Map<string, string>();
  Object.defineProperty(globalThis, "localStorage", { configurable: true, value: {
    getItem: (key: string) => data.get(key), setItem: (key: string, v: string) => data.set(key, v),
  } });
  const key = titleMemoryKey(song);
  assert.ok(setRememberedTitle(key, candidate.title));
  assert.equal(rememberedTitle(titleMemoryKey({ ...song, title: " 여름의   조각 " })), candidate.title);
  for (const override of [{ ownerId: "another" }, { artist: "가수2" }, { title: "여름의 조각!" }])
    assert.equal(rememberedTitle(titleMemoryKey({ ...song, ...override })), undefined);
  const second = titleMemoryKey({ ...song, ownerId: "book2" });
  assert.ok(setRememberedTitle(second, candidate.title));
  assert.ok(setRememberedTitle(key));
  assert.equal(rememberedTitle(key), undefined);
  assert.equal(rememberedTitle(second), candidate.title);
  Object.defineProperty(globalThis, "localStorage", { configurable: true, get() { throw new Error("blocked"); } });
  assert.equal(rememberedTitle(second), undefined);
  assert.equal(setRememberedTitle(second), false);
});

test("new memory retries misses, forgetting expires derived matches and preserves manual choices", () => {
  const entry = { outcome: "not-found", createdAt: 1, searchRevision: LYRICS_SEARCH_REVISION, aliasKey: "a" } as SyncEntry;
  assert.ok(isExpired(entry, 2, "a", candidate.title));
  assert.ok(!isExpired({ ...entry, rememberedTitle: candidate.title }, 2, "a", candidate.title));
  assert.ok(isExpired({ ...entry, outcome: "synced", rememberedTitle: candidate.title }, 2, "a"));
  assert.ok(!isExpired({ ...entry, outcome: "synced" }, 2, "a", candidate.title));
});
