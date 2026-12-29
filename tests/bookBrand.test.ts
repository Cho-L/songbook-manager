import test from "node:test";
import assert from "node:assert/strict";
import { channelUrl, cleanBrand, movePick, featuredSongs } from "../src/utils/bookBrand.ts";
import type { Song } from "../src/types/song.ts";

test("채널 주소만 허용하고 공유 매개변수와 해시를 제거한다", () => {
  for (const [key, url] of [
    ["soop", "https://ch.sooplive.co.kr/music"],
    ["chzzk", "https://chzzk.naver.com/" + "a".repeat(32)],
    ["youtube", "https://www.youtube.com/@music"],
    ["cafe", "https://cafe.naver.com/songbook"],
  ] as const) assert.equal(channelUrl(key, url + "?ref=test#post"), url);
  assert.ok(channelUrl("youtube", "https://youtube.com/@가수"));
  for (const url of ["javascript:alert(1)", "https://youtube.com.example.com/@abc", "https://a@youtube.com/@abc",
    "http://youtube.com/@a", "https://youtube.com:333/@a", "https://youtube.com/redirect", "https://youtube.com/@a%2Fb"]) {
    assert.equal(channelUrl("youtube", url), undefined);
  }
});

test("기본값, 외부 이미지 및 비공개 필드 제거, 대표곡 중복과 삭제 처리", () => {
  assert.deepEqual(cleanBrand(null), { picks: [], links: {} });
  const brand = cleanBrand({ avatar: "https://example.org/img", banner: "data:image/svg+xml;base64,abc",
    email: "private", links: { cafe: "https://example.org/", other: "unknown" }, picks: ["b",2,"b","missing","a","c"] });
  assert.deepEqual(brand, { links: {}, picks: ["b", "missing", "a"] });
  const songs = [{id:"a"}, {id:"b"}] as Song[];
  assert.deepEqual(featuredSongs(songs, brand.picks), [songs[1], songs[0]]);
});

test("reorder featured songs without mutating the saved order or wrapping around", () => {
  const picks = ["a","b","c"];
  assert.deepEqual(movePick(picks,1,-1),["b","a","c"]);
  assert.deepEqual(movePick(picks,1,1),["a","c","b"]);
  assert.equal(movePick(picks,0,-1),picks);
  assert.equal(movePick(picks,2,1),picks);
  assert.deepEqual(picks,["a","b","c"]);
});
