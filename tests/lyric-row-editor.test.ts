import { test } from "node:test";
import assert from "node:assert/strict";
import { editLyricRows, lyricRowError, parseLyrics } from "../src/utils/lyrics";
import { captionRows, presetTracks } from "../src/utils/lyricTracks";

const raw = "[0:01.5]  朝\r\n{번역} 아침\r\n{발음} 아사\r\n\r\n[00:08.20] 夜\r\n{발음} 요루\r\n";
test("editing a line keeps timestamp spelling, CRLF, blanks and unrelated tracks intact", () => {
  const result = editLyricRows(raw, new Map([[2, {text:"夜空", pron:"요조라", trans:"밤하늘"}]]));
  assert.equal(result, raw.replace("夜\r\n{발음} 요루", "夜空\r\n{발음} 요조라\r\n{번역} 밤하늘"));
  assert.deepEqual(parseLyrics(result).map(line => line.time), parseLyrics(raw).map(line => line.time));
});

test("clearing just one companion does not remove the other", () => {
  const row = parseLyrics(raw)[0];
  assert.equal(editLyricRows(raw, new Map([[0, {...row, pron:""}]])), raw.replace("{발음} 아사\r\n", ""));
  assert.equal(editLyricRows(raw, new Map([[0, {...row, trans:"  "}]])), raw.replace("{번역} 아침\r\n", ""));
});

test("edits do not shift repeat lines, untimed rows or timestamp-only breaks", () => {
  const source = "같은 가사\n[00:03]\n같은 가사\n{번역} 기존";
  assert.equal(editLyricRows(source, new Map([[0,{text:"처음",pron:"하나"}],[2,{text:"끝",trans:"기존"}]])),
    "처음\n{발음} 하나\n[00:03]\n끝\n{번역} 기존");
});

test("empty originals, nested timestamp edits and extra lines cannot change row structure", () => {
  for (const row of [{text:" "},{text:"{발음} 다음"},{text:"{번역} 다음"},{text:"[00:04] 다음"},{text:"다음",pron:"a\nb"}]) {
    assert.ok(lyricRowError(row));
    assert.throws(() => editLyricRows(raw, new Map([[0,row]])));
  }
});

test("triple preset displays the saved translation, pronunciation and original in the same order", () => {
  const line = parseLyrics(editLyricRows(raw, new Map([[0,{text:"花", pron:"하나", trans:"꽃"}]])))[0];
  assert.deepEqual(captionRows(presetTracks("triple"), {lines:[line.text], pron:[line.pron!], trans:[line.trans!]}, 0).map(t => t.text), ["꽃", "하나", "花"]);
});
