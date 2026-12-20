import { test } from "node:test";
import assert from "node:assert/strict";
import { historyPicks, smartPicks, songHistory, shuffleSongs } from "../src/utils/historyPicks";
import type { Song } from "../src/types/song";

const now = Date.parse("2026-12-20T00:00:00Z");
const ago = (hours: number) => new Date(now - hours * 3600000).toISOString();
const songs: Song[] = ["a","b","c","d"].map(id => ({
  id, ownerId: id === "d" ? "other" : "own", title: "동명곡", artist: id, tags: [], favorite:false,
  createdAt: "", updatedAt: "",
}));
const done = {songId:"a",source:"web" as const,status:"done" as const,requestedAt:ago(96),doneAt:ago(24)};
const rows = [done,done,{...done,songId:"b",doneAt:ago(48)},...Array.from({length:3},()=>({...done,songId:"b",status:"approved" as const}))];

test("request frequency and completion count give distinct picks without BPM", () => {
  assert.equal(historyPicks(songs,"own",rows,now,"popular")[0].song.id,"b");
  assert.equal(historyPicks(songs,"own",rows,now,"familiar")[0].song.id,"a");
  assert.deepEqual(historyPicks(songs,"own",rows,now,"rediscover").map(p=>p.song.id),["c","b","a"]);
});

test("omit rejected, canceled, pending, invalid, expired and future requests, never count admin as audience", () => {
  const {counts} = songHistory([{...done,status:"canceled"},{...done,status:"pending"},{...done,status:"rejected"},
    {...done,requestedAt:"bad"},{...done,requestedAt:ago(-1)},{...done,requestedAt:ago(720)},
    {...done,source:"admin"},{...done,doneAt:ago(-1)},{...done,songId:null}],now);
  assert.deepEqual(counts.get("a"),{requests:1,completed:1,last:Date.parse(ago(24))});
});
test("omit playing and foreign songs, deprioritize recent completions", () => {
  const picks = historyPicks(songs,"own",[{...done,doneAt:ago(1)},{...done,songId:"b",status:"playing"}],now,"popular");
  assert.deepEqual(picks.map(p=>p.song.id),["c","a"]);
});
test("empty history still rotates through all songs once, without rearranging the book", () => {
  const shuffled = shuffleSongs(songs);
  assert.deepEqual(songs.map(s=>s.id),["a","b","c","d"]);
  assert.deepEqual(historyPicks(shuffled,"own",[],now,"random").map(p=>p.song.id).sort(),["a","b","c"]);
});

test("smart trio explains popular, comeback and discovery without tempo or playlist", () => {
  const old = {...done,songId:"b",requestedAt:ago(240),doneAt:ago(192)};
  const picks = smartPicks(songs,"own",[done,done,old],now);
  assert.deepEqual(picks.map(p=>p.song.id),["a","b","c"]);
  assert.deepEqual(picks.map(p=>p.reason),["시청자 신청 2건","마지막 완료 8일 전 · 신청 1건","최근 완료 기록 없음"]);
});

test("smart picks skip live queue, KST today and direct completions across midnight", () => {
  const late = now + 14 * 3600000; // 23:00 KST
  assert.deepEqual(smartPicks(songs,"own",[
    {...done,doneAt:ago(9)}, {...done,songId:"b",status:"approved"}, {...done,songId:"c",status:"playing"},
  ],late),[]);
  const picks = smartPicks(songs,"own",[
    {...done,source:"admin",doneAt:ago(4)}, {...done,songId:"b",source:"admin",doneAt:ago(7)},
    {...done,songId:"c",doneAt:ago(-1)},
  ],now-8*3600000);
  assert.equal(picks.length,3); // future completions do not block
  const midnight = smartPicks(songs,"own",[
    {...done,source:"admin",doneAt:ago(11)}, {...done,songId:"b",source:"admin",doneAt:ago(14)}
  ],now-8*3600000);
  assert.deepEqual(midnight.map(p=>p.song.id),["c","b"]);
  assert.equal(midnight[1].requests,0);
});

test("short books and the last page never recycle songs to fill a trio", () => {
  const book = Array.from({length:10},(_,i)=>({...songs[0],id:String(i)}));
  for (let n=0;n<=book.length;n++) {
    const picks = smartPicks(book.slice(0,n),"own",[],now);
    assert.deepEqual(picks.map(p=>p.song.id),book.slice(0,n).map(s=>s.id));
    assert.ok(picks.every(p=>p.reason.includes("랜덤")));
  }
});
