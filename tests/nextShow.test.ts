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

test("compare distinct title and artist pairs against the last completed archive only", () => {
  const a = song("a"), b = song("b");
  const result = nextShow("book", show(100,a,a,b), [
    show(10,b), show(90,song("alias","Ａ","BAND"),a,song("c","b","Other")), show(95,b), show(100,a,b)
  ], []);
  assert.deepEqual([result.unique,result.previous,result.repeated], [2,2,1]);
  assert.equal(nextShow("book",current,[],[]).repeated,null);
});

test("count appearances once per recording and break frequency ties by longest absence", () => {
  const a = song("a"), b = song("b"), c = song("c"), d = song("d");
  const result = nextShow("book", current, [
    show(10,a,b,c,d), show(30,b,c,d), show(50,a,d), show(80,c,c,song("x"),song("x"))
  ], [a,b,c,d,song("x")]);
  assert.deepEqual(result.frequent.map(p=>[p.song.id,p.count]), [["d",3],["c",3],["b",2]]);
});

test("recommend unrecorded songs by this artist first without suggesting ambiguous songs", () => {
  const a = song("a"), b = song("b"), c = song("c","c","Other");
  const result = nextShow("book",current,[show(10,a,c)], [a,b,c,song("ab"),song("d"),song("e","D")]);
  assert.deepEqual(result.artist.map(p=>p.song.id),["b","a"]);
  assert.deepEqual(result.frequent,[]);
  assert.deepEqual(nextShow("book",show(100),[show(10,a),show(30,a)],[a]).frequent,[]);
});
