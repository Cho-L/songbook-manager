import assert from "node:assert/strict";
import test from "node:test";
import { canRestore, reservationFor, wheelRequest } from "../src/utils/nextRequest.ts";

test("next song preserves the rest, undo tolerates arrivals but not changes", () => {
  const ids = ["a","b","c"];
  const receipt = reservationFor(ids,"c","하늘","투표");
  assert.ok(receipt);
  assert.equal(receipt.restore,3);
  assert.deepEqual(receipt.order,["c","a","b"]);
  assert.deepEqual(ids,["a","b","c"]);
  assert.ok(canRestore(receipt,["c","a","b","d"]));
  for (const list of [["c","b","a"],["c","a"],["a","b"]]) assert.ok(!canRestore(receipt,list));
  for (const target of ["a","missing"]) assert.equal(reservationFor(ids,target,"곡","룰렛"),null);
});

test("wheel resolves only a unique song id", () => {
  const row = { id:"a", song_id:"song" };
  assert.equal(wheelRequest([row],"song"),"a");
  assert.equal(wheelRequest([row,{...row,id:"b"}],"song"),null);
  assert.equal(wheelRequest([{id:"c",song_id:null}],"title"),null);
});
