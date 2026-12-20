import { test } from "node:test";
import assert from "node:assert/strict";
import { checkSong, moveTrack } from "../src/utils/playlistPrep";
import type { Song } from "../src/types/song";

const song: Song = { id: "1", ownerId: "a", title: "Song", artist: "Test", tags: [], favorite: false, createdAt: "", updatedAt: "" };

test("empty, timestamp-only and orphan tracks do not count as lyrics", () => {
  for (const lyrics of ["", "  ", "[00:01]  ", "{발음} 하나\n{번역} 둘"]) {
    assert.deepEqual(checkSong({...song, lyrics}).issues, ["MR 없음", "가사 없음"]);
  }
});

test("check MR and saved lyrics independently, excluding blanks and companion tracks", () => {
  const lyrics = "[00:00] 夜\n{발음} 요루\n{번역} 밤\n\n[00:04] 朝";
  const check = checkSong({...song, lyrics});
  assert.deepEqual(check.issues, ["MR 없음"]);
  assert.ok(check.synced && check.hasTranslation && check.hasPronunciation);
  assert.deepEqual(checkSong({...song, lyrics, youtubeVideoId: "video"}).issues, []);
});

test("distinguish partial sync from untimed lyrics", () => {
  const base = {...song, youtubeVideoId: "video"};
  assert.deepEqual(checkSong({...base, lyrics: "one\ntwo"}).issues, ["가사 싱크 없음"]);
  assert.deepEqual(checkSong({...base, lyrics: "[00:00] one\ntwo"}).issues, ["일부만 싱크"]);
});

test("moves preserve all entries and leave original available for rollback", () => {
  const ids = ["a", "b", "c"];
  assert.deepEqual(moveTrack(ids, 0, 2), ["b","c","a"]);
  assert.deepEqual(moveTrack(ids, 2, 0), ["c","a","b"]);
  assert.deepEqual(ids, ["a","b","c"]);
  for (const n of [-1,0,3,1.5]) assert.equal(moveTrack(ids, 0, n), ids);
});

test("pronunciation is optional and checked per Japanese lyric line", () => {
  const ready = { ...song, youtubeVideoId: "abcdefghijk", lyrics: "[00:01]きみ\n{발음} 키미\n[00:02]キミ" };
  assert.deepEqual(checkSong(ready).issues, []);
  assert.equal(checkSong(ready).missingPronunciation, true);
  assert.equal(checkSong({ ...ready, lyrics: ready.lyrics + "\n{발음} 키미\n[00:03]너" }).missingPronunciation, false);
  assert.equal(checkSong({ ...ready, lyrics: "[00:01]너와 나" }).missingPronunciation, false);
});
