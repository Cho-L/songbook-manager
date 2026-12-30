import test from "node:test";
import assert from "node:assert/strict";
import { cardStyle, publicBookUrl, publicCard } from "../src/utils/bookShare.ts";
import { DEFAULT_BOOK_DESIGN } from "../src/types/bookDesign.ts";
import type { Song } from "../src/types/song.ts";

const id = "10000000-0000-4000-8000-00000000000a";

test("공유 주소는 관리자 경로, 필터, 해시, 인증 정보를 포함하지 않는다", () => {
  const base = "https://example.org/books/" + id;
  const origin = "https://user:pass@example.org/admin?token=secret&q=music#private";
  assert.equal(publicBookUrl(origin, id, false), base);
  assert.equal(publicBookUrl(origin, id, true), base + "/request");
  assert.equal(publicBookUrl(origin, "../admin", false), null);
  assert.equal(publicBookUrl(origin, "demo-owner", false), null);
  assert.equal(publicBookUrl("file:///local", id, true), null);
});

test("홍보 카드는 공개 제목, 이미지, 대표곡 제목 및 가수만 사용한다", () => {
  const design = { ...DEFAULT_BOOK_DESIGN, description: "test", brand: { picks: ["one","missing"], links: { cafe: "https://cafe.naver.com/test" } } };
  const songs = [{id: "one", title: "달빛", artist: "가수", memo: "memo", lyrics: "lyrics", ownerId: id}] as Song[];
  assert.deepEqual(publicCard("노래책", design, songs), {title: "노래책", picks: [{title:"달빛",artist:"가수"}], avatar:undefined, banner:undefined});
  assert.deepEqual(publicCard("노래책", design, []).picks, []);
});

test("card palette preserves readable colors and excludes unrelated fields", () => {
  const style = cardStyle({...DEFAULT_BOOK_DESIGN, font:"serif", title:"private", backgroundColor:"#fff4f1", textColor:"#401c31",accentColor:"#a32b58"});
  assert.deepEqual(style,{bg:"#fff4f1", text:"#401c31", accent:"#a32b58", font:"serif"});
});

test("card palette corrects unreadable foregrounds on light and dark books", () => {
  for (const [bg,expected] of [["#ffffff","#000000"],["#101323","#ffffff"]]) {
    const style = cardStyle({...DEFAULT_BOOK_DESIGN, backgroundColor:bg, textColor:bg, accentColor:bg});
    assert.equal(style.text,expected);
    assert.equal(style.accent,expected);
  }
});
