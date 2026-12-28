import test from "node:test";
import assert from "node:assert/strict";
import { findChatRequestSongs, searchSongs } from "../src/utils/search.ts";
import { normalizeForSearch, toChoseong } from "../src/utils/searchNormalize.ts";
import type { Song } from "../src/types/song.ts";

const mk = (id: string, title: string, artist: string, extra: Partial<Song> = {}): Song => ({
  id, ownerId: "o", title, artist, tags: [], favorite: false, createdAt: "", updatedAt: "", ...extra,
});
const songs = [
  mk("1", "이름에게", "아이유"),
  mk("2", "밤편지", "아이유"),
  mk("3", "Dear Name", "다른가수"),
  mk("4", "夜に駆ける", "YOASOBI"),
  mk("5", "Custom", "나", { titleAliases: ["커스텀별칭"] }),
];
const ids = (q: string) => searchSongs(songs, q).map((s) => s.id);

for (const q of ["이름에게 / 아이유", "Dear Name / IU", "Dear Name / 아이유", "이름에게 / IU", "dear name iu", "DEAR-NAME"]) {
  test(`alias: ${q}`, () => assert.ok(ids(q).includes("1"), q));
}
test("artist mismatch excludes", () => assert.ok(!ids("Dear Name / IU").includes("3")));
test("japanese original vs english/korean", () => {
  assert.ok(ids("YOASOBI").includes("4"));
  assert.ok(ids("ヨアソビ").includes("4"));
  assert.ok(ids("요아소비").includes("4"));
  assert.ok(ids("夜に駆ける / 요아소비").includes("4"));
});
test("per-song alias", () => assert.deepEqual(ids("커스텀별칭"), ["5"]));
test("choseong", () => assert.ok(ids("ㅇㄹㅇㄱ").includes("1")));
test("NFKC", () => assert.equal(normalizeForSearch("ＤＥＡＲ　Ｎame"), "dearname"));
test("choseong fn", () => assert.equal(toChoseong("이름"), "ㅇㄹ"));
test("empty query returns all", () => assert.equal(ids("").length, songs.length));

test("chat requests match partial titles, artist aliases and individual song aliases", () => {
  assert.deepEqual(findChatRequestSongs(songs, "!신청 밤 편 / IU")?.map((s) => s.id), ["2"]);
  assert.deepEqual(findChatRequestSongs(songs, "！신청 dear / ＩＵ")?.map((s) => s.id), ["1"]);
  assert.deepEqual(findChatRequestSongs(songs, "!신청 커스텀")?.map((s) => s.id), ["5"]);
});

test("chat requests prefer exact titles over versions and ignore matches on unrelated fields", () => {
  const catalog = [
    ...songs,
    mk("live", "밤편지 (Live)", "아이유"),
    mk("cover", "밤편지 (커버)", "다른 가수"),
    mk("tag", "다른 곡", "다른 가수", { tags: ["밤편지"] }),
  ];
  assert.deepEqual(findChatRequestSongs(catalog, "!신청 밤편지")?.map((s) => s.id), ["2"]);
  assert.deepEqual(findChatRequestSongs(catalog, "!신청 밤편 / 아이유")?.map((s) => s.id), ["2", "live"]);
  assert.deepEqual(findChatRequestSongs(catalog, "!신청 밤편지 live")?.map((s) => s.id), ["live"]);
  assert.deepEqual(findChatRequestSongs(catalog, "!신청 아이유"), []);
  assert.deepEqual(findChatRequestSongs(catalog, "!신청 / 아이유"), []);
  assert.deepEqual(findChatRequestSongs(catalog, "!신청"), []);
  assert.equal(findChatRequestSongs(catalog, "밤편지"), null);
});

test("chat requests can use a literal slash in a song title", () => {
  const slash = [mk("slash", "A/B", "가수")];
  assert.equal(findChatRequestSongs(slash, "!신청 A/B")?.[0]?.id, "slash");
  assert.equal(findChatRequestSongs(slash, "!신청 A/B / 가수")?.[0]?.id, "slash");
});

test("chat supports compact requests and both artist orders without guessing between artists",()=>{
  const catalog = [...songs,mk("other","밤편지","다른 가수"),mk("ver","밤편지 Live","아이유")];
  const matches = (text:string)=>findChatRequestSongs(catalog,text)?.map(s=>s.id);
  assert.deepEqual(matches("！신청밤편지"),["2","other"]);
  for (const input of ["아이유 밤편지","밤편지 아이유","IU 밤편지","밤편지 / IU"]) {
    assert.deepEqual(matches("!신청 "+input),["2"]);
  }
  assert.deepEqual(matches("!신청 다른 가수 밤편지"),["other"]);
  assert.equal(matches("!신청취소"),undefined);
  assert.equal(matches("일반 !신청 밤편지"),undefined);
});
