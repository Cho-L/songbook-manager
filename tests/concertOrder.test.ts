import assert from "node:assert/strict";
import test from "node:test";
import { concertOrder, filterOrder, ORDER_SIZE } from "../src/utils/concertOrder";

const first = {id:"a", ownerId:"book", title:"달빛", artist:"노을", tags:[], favorite:false, createdAt:"", updatedAt:""};
const second = {...first, id:"b", title:"99", artist:"Singer"};
const byId = new Map([[first.id,first], [second.id,second]]);
const rows = concertOrder(["b","missing","a","b"], byId);

test("concert filtering preserves the playback positions of duplicates and skips missing entries", () => {
  assert.deepEqual(rows.map(row => row.index), [0,2,3]);
  for (const text of ["99","singer"]) assert.deepEqual(filterOrder(rows,text).map(row => row.index),[0,3]);
  assert.deepEqual(filterOrder(rows,"ㄷㅂ").map(row=>row.index),[2]);
  assert.equal(filterOrder(rows,"  "),rows);
});

test("concert number lookup is one-based even across page boundaries", () => {
  const long = concertOrder(Array(ORDER_SIZE+1).fill("a"),byId);
  assert.equal(filterOrder(long, "#"+(ORDER_SIZE+1))[0].index,ORDER_SIZE);
  assert.deepEqual(filterOrder(rows,"#2"),[]);
  assert.deepEqual(filterOrder(rows,"#0"),[]);
});
