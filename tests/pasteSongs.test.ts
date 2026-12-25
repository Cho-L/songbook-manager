import test from "node:test";
import assert from "node:assert/strict";
import { parsePastedSongs, PASTE_LIMIT, type PasteOrder } from "../src/utils/pasteSongs.ts";

const read = (text: string, order: PasteOrder = "title-first") => {
  const { ready, noArtist } = parsePastedSongs(text, order);
  return [...ready, ...noArtist].map((song) => [song.title, song.artist]);
};
test("memo lists are read with common separators and list marks", () => {
  assert.deepEqual(read("1. 밤편지 - 아이유\r\n2) 8282 / 다비치\n• 좋은 날 – 아이유\n\n夜に駆ける | YOASOBI\n10.봄날/방탄소년단"),
    [["밤편지", "아이유"], ["8282", "다비치"], ["좋은 날", "아이유"], ["夜に駆ける", "YOASOBI"], ["봄날", "방탄소년단"]]);
  assert.deepEqual(read("아이유 - 밤편지\n잔나비 - 꿈과 책과 힘과 벽", "artist-first"), [["밤편지", "아이유"], ["꿈과 책과 힘과 벽", "잔나비"]]);
});
test("titles that look like list marks or contain separators survive", () => {
  assert.deepEqual(read("24시간이 모자라 - 선미\n8282 - 다비치\n1-800-273-8255 - Logic\nLove Dive - Live Ver. - 아이브\nBack in Black - AC/DC"),
    [["24시간이 모자라", "선미"], ["8282", "다비치"], ["1-800-273-8255", "Logic"], ["Love Dive - Live Ver.", "아이브"], ["Back in Black", "AC/DC"]]);
  assert.deepEqual(read("아이브 - Love Dive - Live Ver.", "artist-first"), [["Love Dive - Live Ver.", "아이브"]]);
});
test("spreadsheet columns work with or without a header and number column", () => {
  assert.deepEqual(read("1\t밤편지\t아이유\tC\n2\t봄날\t방탄소년단\tD"), [["밤편지", "아이유"], ["봄날", "방탄소년단"]]);
  assert.deepEqual(read("밤편지\t아이유\n8282\t다비치"), [["밤편지", "아이유"], ["8282", "다비치"]]);
  assert.deepEqual(read("1\t밤편지 - 아이유\n2\t봄날 - 방탄소년단"), [["밤편지", "아이유"], ["봄날", "방탄소년단"]]);
  assert.deepEqual(read("밤편지, 아이유\nA, B, C"), [["밤편지", "아이유"], ["A, B, C", ""]]);
  const table = parsePastedSongs("번호\t가수\t노래 제목\t키\n1\t아이유\t밤편지\tC", "title-first");
  assert.ok(table.hasHeader);
  assert.deepEqual([table.ready[0].title, table.ready[0].artist, table.ready[0].key], ["밤편지", "아이유", "C"]);
  assert.deepEqual(read('제목,가수\n"Hello, 안녕",아델'), [["Hello, 안녕", "아델"]]);
});
test("duplicates and lines without an artist are separated instead of guessed", () => {
  const result = parsePastedSongs("밤편지 - 아이유\n밤편지  -  아이유\n좋은 날 - 아이유\n제목만 있는 곡", "artist-first");
  assert.equal(result.duplicates, 1);
  assert.deepEqual(result.noArtist.map((song) => song.title), ["제목만 있는 곡"]);
  const known = parsePastedSongs("좋은 날 - 아이유\n라일락 - 아이유", "title-first", [{ title: "좋은 날", artist: "아이유" }]);
  assert.deepEqual([known.ready.map((song) => song.title), known.duplicates], [["라일락"], 1]);
});
test("empty text and very long lists are safe", () => {
  assert.deepEqual(parsePastedSongs(" \n ", "title-first"), { ready: [], noArtist: [], duplicates: 0, unreadable: 0, overLimit: false, hasHeader: false });
  const long = Array.from({ length: PASTE_LIMIT + 5 }, (_, i) => `곡${i} - 가수`).join("\n");
  const result = parsePastedSongs(long, "title-first");
  assert.equal(result.ready.length, PASTE_LIMIT); assert.ok(result.overLimit);
  assert.equal(parsePastedSongs("제목\t가수\n" + long.split("\n").slice(0, PASTE_LIMIT).join("\n").replaceAll(" - ", "\t"), "title-first").overLimit, false);
});
