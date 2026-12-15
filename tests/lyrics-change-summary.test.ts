import { test } from "node:test";
import assert from "node:assert/strict";
import { buildPreview, textForApply } from "../src/lyrics/apply";
import { compareLyrics, hasUsableSync } from "../src/lyrics/changeSummary";

const original = "朝の空\n{발음} 아사노 소라\n{번역} 아침 하늘\n\n夜の空\n{번역} 밤하늘";
const syncedLyrics = "[00:00] 朝の空\n[00:08] 夜の空";

test("only valid timed candidate lyrics qualify for the sync filter", () => {
  for (const raw of [undefined, "", "plain", "[00:00] one", "[00:00]\n[00:02]"]) {
    assert.equal(hasUsableSync(raw), false);
  }
  assert.equal(hasUsableSync(syncedLyrics), true);
});

test("time-only preview uses the actual text to be saved and keeps companions", () => {
  const preview = buildPreview({id:"fixture", title:"空", artist:"테스트", source:"test", syncedLyrics}, {ownLyrics:original});
  const change = compareLyrics(original, textForApply(preview, "align")!);
  assert.deepEqual(change.saved, {원문:2, 싱크:0, 발음:1, 번역:2});
  assert.deepEqual(change.result, {...change.saved, 싱크:2});
  assert.deepEqual(change.warnings, []);
  assert.equal(change.after[0].time, 0);
  assert.equal(change.after[0].pron, "아사노 소라");
  assert.equal(change.after.at(-1)?.trans, "밤하늘");
});

test("translation-only loss is not reported as a pronunciation loss", () => {
  const change = compareLyrics("朝\n{번역} 아침", "朝");
  assert.deepEqual(change.warnings, ["기존 번역 1줄이 모두 사라져요."]);
});

test("same number of pronunciation rows can still overwrite manual edits", () => {
  const change = compareLyrics(original, original.replace("아사노", "아사 노"));
  assert.equal(change.warnings.length, 1);
  assert.match(change.warnings[0], /발음/);
});

test("partial sync and translation reductions are counted independently", () => {
  const change = compareLyrics("[00:01] 가\n{번역} A\n[00:02] 나\n{번역} B", "[00:00] 가\n{번역} A\n나");
  assert.deepEqual(change.result, {원문:2, 싱크:1, 발음:0, 번역:1});
  assert.equal(change.warnings.length, 2);
});
