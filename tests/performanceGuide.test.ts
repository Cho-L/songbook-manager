import { test } from "node:test";
import assert from "node:assert/strict";
import { performanceGuide, type Tempo } from "../src/utils/performanceGuide";
import type { Song } from "../src/types/song";
import type { SongRequest } from "../src/utils/songRequest";
import { checkSong } from "../src/utils/playlistPrep";

const now = Date.parse("2026-12-19T16:00:00Z");
const at = (hours: number) => new Date(now - hours * 3600000).toISOString();
function row(id: string, position: number, status: SongRequest["status"] = "approved") {
  return { id, position, source: "web" as const, requestedAt: at(24), bookId: "own", title: id, artist: "singer", songId: id, status, doneAt: at(1), requesterName: "private" };
}
function getPrep(id: string) {
  if (id === "deleted") return;
  const song: Song = { id, ownerId: id === "foreign" ? "other" : "own", title: id, artist: "singer", tags: [],
    createdAt: "", updatedAt: "", favorite: false, youtubeVideoId: "abcdefghijk",
    lyrics: id === "missing" ? "plain" : "[00:01]line", bpm: id === "slow" ? 90 : id === "fast" ? 120 : undefined };
  return checkSong(song);
}
const guide = (rows: Parameters<typeof performanceGuide>[0], tempo: Tempo = "queue") =>
  performanceGuide(rows, "own", now, tempo, getPrep);

test("order and explicit BPM preferences never mutate the queue", () => {
  const rows = [row("fast",3),row("unknown",1),row("slow",2)];
  assert.equal(guide(rows).pick?.id, "unknown");
  assert.equal(guide(rows,"slow").pick?.order, 2);
  assert.equal(guide(rows,"fast").pick?.order, 3);
  assert.equal(guide([rows[1]],"fast").pick?.matches, false);
  assert.equal(rows[0].id,"fast");
});

test("skip unavailable, playing, unapproved and other book entries", () => {
  assert.equal(guide([row("deleted",1),row("missing",2),row("foreign",3),row("a",4),row("a",0,"playing"),
    row("b",5,"pending"),{...row("c",6),bookId:"other"}]).pick, undefined);
});

test("non-repeat outranks tempo, encore only when necessary", () => {
  const rows = [row("fast",1),row("fast",0,"done")];
  assert.equal(guide([...rows,row("slow",2)],"fast").pick?.id,"slow");
  assert.equal(guide(rows).pick?.repeat,true);
  assert.equal(guide([rows[0],{...rows[1], doneAt:at(6)}]).pick?.repeat,false);
});

test("setlist follows completion across midnight without requester data", () => {
  const rows = [row("last",1,"done"),{...row("first",2,"done"), doneAt: at(3)},row("no",3,"canceled"),
    ...[null,at(-1),at(6),"bad"].map(doneAt => ({...row("no",4,"done"),doneAt})),
    {...row("other",5,"done"),bookId:"other"}];
  assert.deepEqual(guide(rows).setlist,["1. first · singer","2. last · singer"]);
});

test("missing BPM may use genre or tags, measured tempo wins over hints", () => {
  const lookup = (id: string) => {
    const prep = getPrep(id)!;
    prep.song.genre = "발라드";
    if (id === "mixed") prep.song.tags = ["댄스"];
    return prep;
  };
  const a = row("a",1);
  const pick = (rows: typeof a[]) => performanceGuide(rows,"own",now,"slow",lookup).pick;
  assert.equal(pick([a])?.hinted,true);
  assert.equal(pick([a,row("slow",2)])?.id,"slow");
  assert.equal(pick([row("fast",1)])?.matches,false);
  assert.equal(pick([row("mixed",1)])?.matches,false);
});

test("queue history ranks prepared approved tracks, respects owner and recent repeat", () => {
  const pending = [row("a",1),row("b",2)];
  const old = {...row("b",0,"done"),doneAt:at(12)};
  assert.equal(guide([...pending, old],"popular").pick?.id,"b");
  assert.equal(guide([...pending, old],"familiar").pick?.id,"b");
  assert.equal(guide([...pending, {...old,bookId:"other"}],"popular").pick?.id,"a");
  assert.equal(guide([...pending, {...old,doneAt:at(2)}],"popular").pick?.id,"a");
  assert.equal(guide([...pending, row("b",3,"pending")],"popular").pick?.id,"a");
});

test("direct completions influence queue picks and setlist only in the matching book", () => {
  const rows = [row("a",1),row("b",2)];
  const recent = [{ songId:"a",time: now - 5000 },{songId:"foreign",time:now}];
  const result = performanceGuide(rows,"own",now,"queue",getPrep,recent);
  assert.equal(result.pick?.id,"b");
  assert.deepEqual(result.setlist,["1. a · singer"]);
  assert.equal(rows.length,2);
});
