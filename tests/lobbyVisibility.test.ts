import test from "node:test";
import assert from "node:assert/strict";
import { listedBook } from "../src/utils/lobbyVisibility.ts";
import { groupByDay, releaseNotes } from "../src/data/releaseNotes.ts";

test("public directory excludes empty and specifically identified test books only",()=>{
  assert.equal(listedBook("새로운 노래책",0),false);
  assert.equal(listedBook("Test용 노래책"), false);
  assert.equal(listedBook("일반 노래책"), true);
  for (const name of ["Test용 노래책","  TEST용   노래책 ","Ｔｅｓｔ용노래책"]) assert.equal(listedBook(name,2),false);
  for (const name of ["테스트","Contest","Test용 노래책 시즌 2","새로운 노래책"]) assert.equal(listedBook(name,1),true);
});
test("history preserves all updates in release order with one row per day",()=>{
  const [latest,...previous] = releaseNotes;
  assert.ok(previous.every(n=>n.version<latest.version));
  const days = groupByDay(previous);
  assert.equal(days.length,new Set(previous.map(n=>n.date)).size);
  assert.deepEqual(days.flatMap(([,notes])=>notes),previous);
  assert.equal(days.find(([date])=>date==="2026-12-19")?.[1].length,8);
});
