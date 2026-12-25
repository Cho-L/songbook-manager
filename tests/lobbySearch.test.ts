import test from "node:test";
import assert from "node:assert/strict";
import { acceptingFirst, matchBook } from "../src/utils/lobbySearch";
import type { Song } from "../src/types/song";

const song: Song = {
  ownerId: "a", id: "1", title: "밤편지", artist: "아이유",
  titleAliases: ["Through the Night"], artistAliases: ["IU"],
  tags: [], favorite: false, createdAt: "", updatedAt: "",
};
const songs = [song, { ...song, id: "2", title: "이름에게", titleAliases: [] }];
const find = (query: string) => matchBook("달빛 노래방", "별이", songs, query);

test("노래책이나 방송인만 일치하면 전체 곡으로 이동한다", () => {
  for (const q of ["", "달빛노래", "별이"]) assert.equal(find(q)?.search, "");
  assert.equal(find("없는곡"), null);
  assert.equal(find("!!!"), null);
});

test("제목, 초성, 별칭, 가수 조합을 노래책에서도 찾는다", () => {
  for (const q of ["밤편지", "ㅂㅍㅈ", "Through the Night / IU", "밤편지 / 아이유"]) {
    assert.equal(find(q)?.first, song);
    assert.equal(find(q)?.count, 1);
    assert.equal(new URLSearchParams(find(q)?.search).get("q"), q);
  }
  assert.equal(find("아이유")?.count, 2);
});

test("특수문자가 있는 곡 검색어는 하나의 q로만 전달한다", () => {
  const title = "C++ & B#";
  const hit = matchBook("책", "별", [{ ...song, title }], title);
  assert.deepEqual([...new URLSearchParams(hit?.search)], [["q", title]]);
});

test("accepting books come first while each group keeps the chosen order",()=>{
  const books=[["a",false],["b",true],["c",null],["d",true]].map(([id,accepting])=>({id,accepting:accepting as boolean|null}));
  assert.deepEqual(acceptingFirst(books).map(b=>b.id),["b","d","a","c"]);
  assert.deepEqual(books.map(b=>b.id),["a","b","c","d"]);
});
