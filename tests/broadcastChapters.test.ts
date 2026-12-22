import test from "node:test";
import assert from "node:assert/strict";
import { active, append, chapterHint, chapterKey, stamp } from "../src/utils/broadcastChapters.ts";

const start = Date.UTC(2026,11,20,23,58);
const sheet = { start, lines:["00:00 방송 시작"], closed:false };
test("elapsed time includes midnight, minutes, hours and leading zeroes",()=>{
  assert.deepEqual([0,9,60,3599,3600,36900].map(stamp),["00:00","00:09","01:00","59:59","1:00:00","10:15:00"]);
  const song = append(sheet,start+3600123," 무희\n踊り子 ","Vaundy");
  assert.deepEqual(song.lines,["00:00 방송 시작","1:00:00 무희 踊り子 - Vaundy"]);
  assert.equal(append(song,start+3600222,"무희 踊り子","Vaundy"),song);
});
test("first second and later repeated songs",()=>{
  const song = append(sheet,start+555,"첫눈","");
  assert.deepEqual(song.lines,["00:00 첫눈"]);
  assert.deepEqual(append(song,start+60000,"첫눈","").lines,["00:00 첫눈","01:00 첫눈"]);
  assert.deepEqual(sheet.lines,["00:00 방송 시작"]);
});
test("recording window is scoped, finite and opt-in",()=>{
  assert.notEqual(chapterKey("a"),chapterKey("b"));
  assert.equal(active(sheet,start+43200000-1),true);
  for (const t of [start-1,start+43200000]) assert.equal(append(sheet,t,"곡",""),sheet);
  const closed = {...sheet,closed:true};
  assert.equal(append(closed,start+1,"곡",""),closed);
});
test("chapter guidance catches invalid times, nonascending and short intervals",()=>{
  assert.match(chapterHint(["00:02 a"]),/00:00/);
  assert.match(chapterHint(["00:00 a","00:60 b"]),/2번째 줄/);
  assert.match(chapterHint(["00:00 a","00:09 b"]),/10초/);
  assert.match(chapterHint(["00:00 a","00:10 b"]),/3개/);
  assert.match(chapterHint(["00:00 a","00:10 b","00:05 c"]),/3번째/);
  assert.match(chapterHint(["00:00 a","00:10 b","1:00:00 c"]),/마지막/);
});
