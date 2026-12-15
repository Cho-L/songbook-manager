import test from "node:test";
import assert from "node:assert/strict";
import { getSongAliases } from "../src/utils/songAliases";
import { buildSearchPlan } from "../src/lyrics/searchPlan";
import { orderByMrDuration, suggestOriginalTitle } from "../src/lyrics/recordingHints";
import { isExpired } from "../src/lyrics/cache";
import { LYRICS_SEARCH_REVISION, type SyncEntry } from "../src/lyrics/types";
import { isAutoAccept, rankCandidates } from "../src/lyrics/matching";

test("artist-scoped Korean names try native pairs early without accepting live versions", () => {
  for (const [title, artist, native, name] of [
    ["무희", "Vaundy", "踊り子", "Vaundy"], ["무희", "바운디", "踊り子", "Vaundy"],
    ["너는 록을 듣지 않아", "아이묭", "君はロックを聴かない", "あいみょん"],
  ]) {
    const aliases = getSongAliases({ title, artist });
    const plan = buildSearchPlan(title, artist, aliases);
    assert.ok(plan.slice(0, 3).some((s) => s.title === native && s.artist === name));
    assert.ok(!getSongAliases({ title, artist: "다른 가수" }).titles.includes(native));
    const candidate = { title: native, artist: name, source: "test", id: "1", syncedLyrics: "[00:01] a\n[00:02] b" };
    const rank = (suffix: string) => rankCandidates({ title, artist }, [{ ...candidate, title: native + suffix }], { ...aliases, trusted: true })[0];
    assert.ok(isAutoAccept(rank(""), true));
    assert.ok(!isAutoAccept(rank(" (Live)"), true));
  }
});

test("MR metadata only suggests unambiguous spellings for review", () => {
  const suggest = (video: string, known: string[] = []) => suggestOriginalTitle(video, "여름의 조각", ["라온"], known);
  assert.equal(suggest("【カラオケ】라온 - 夏のかけら"), "夏のかけら");
  assert.equal(suggest("夏のかけら / 라온 (MR)"), "夏のかけら");
  assert.equal(suggest("라온 - 夏のかけら", ["夏のかけら"]), undefined);
  for (const v of ["다른 가수 - 夏のかけら", "라온 - 夏のかけら (Live)", "라온 - 夏のかけら - 春", "라온 - カバー夏", "라온 - 夏,春"])
    assert.equal(suggest(v), undefined);
});

test("MR duration breaks only display ties, preserving original pool and version boundaries", () => {
  const base = { id: "1", title: "a", artist: "b", source: "test", confidence: 1, titleSimilarity: 1, artistSimilarity: 1, versionMismatch: false, duration: 240 };
  const pool = [base, { ...base, id: "2", duration: 210 }, { ...base, id: "3", versionMismatch: true, duration: 200 }];
  assert.deepEqual(orderByMrDuration(pool, 200).map(c => c.id), ["2", "1", "3"]);
  assert.deepEqual(orderByMrDuration(pool, 0).map(c => c.id), ["1", "2", "3"]);
});

test("new spellings invalidate failed lookups but retain successful sync", () => {
  const entry = { outcome: "not-found", searchRevision: LYRICS_SEARCH_REVISION, createdAt: 1, aliasKey: "a" } as SyncEntry;
  assert.equal(isExpired(entry, 2, "a"), false);
  assert.equal(isExpired(entry, 2, "b"), true);
  assert.equal(isExpired({ ...entry, outcome: "synced" }, 2, "b"), false);
});
