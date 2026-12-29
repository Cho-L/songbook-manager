import { test } from "node:test";
import assert from "node:assert/strict";
import { nextShow } from "../src/utils/nextShow.ts";

const song = (id: string, title = id, artist = "Band", ownerId = "book") =>
  ({id, title, artist, ownerId});
const show = (start: number, ...tracks: ReturnType<typeof song>[]) =>
  ({start, end: start + 10, tracks});
const current = show(100, song("Ａ B"), song("ab", "ab", "band"));

test("count unique tracks and suggest only unambiguous songs in the current book", () => {
  const result = nextShow("book", current, [show(80, song("deleted"), song("other", "ab", "Solo"))],
    [song("ab"), song("other", "ab", "Solo"), song("1","C"), song("2"," c "),
      song("wrong","D","Band","another"), song("empty"," ")]);
  assert.equal(result.unique, 1);
  assert.equal(result.previous, 2);
  assert.deepEqual(result.picks.map(p => p.song.id), ["other"]);
});

test("use the last appearance in completed earlier recordings and cap at three", () => {
  const [a,b,c,d] = ["a","b","c","d"].map(id => song(id,id,"Other"));
  const result = nextShow("book", current, [show(20,a,b),show(90,a),show(50,c),show(95,d),show(110,d)],
    [a,b,c,d,song("fallback")]);
  assert.equal(result.previous, 1);
  assert.deepEqual(result.picks.map(p => [p.song.id,p.rank]), [["b",3],["c",2],["a",1]]);
});

test("without an archive match only known artists from this show", () => {
  const result = nextShow("book", show(100,song("a"),song("b","b","")), [],
    [song("unknown","c",""),song("other","d","Solo"),song("match","e","B AND")]);
  assert.equal(result.previous, null);
  assert.deepEqual(result.picks.map(p => p.song.id), ["match"]);
});

test("empty shows do not suggest tracks from history", () => {
  assert.deepEqual(nextShow("book", show(100), [show(20,song("a"))], [song("a")]).picks, []);
});
