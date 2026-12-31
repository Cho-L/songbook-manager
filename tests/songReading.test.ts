import { test } from "node:test";
import assert from "node:assert/strict";
import { readingKey, parseReading } from "../src/utils/songReading";

test("reading settings are limited to the signed-in owner's book and song", () => {
  assert.equal(readingKey(undefined,"a","x"),null);
  assert.equal(readingKey("b","a","x"),null);
  assert.equal(readingKey("a","a",""),null);
  assert.notEqual(readingKey("a","a","x"),readingKey("a","a","y"));
  assert.notEqual(readingKey("a","a","x"),readingKey("b","b","x"));
  assert.notEqual(readingKey("a:b","a:b","c"),readingKey("a","a","b:c"));
});
test("reading preferences retain independent sizes and ignore unsupported fields", () => {
  const valid = {first:false, pron:false, trans:true, size:0, focus:3};
  assert.deepEqual(parseReading(JSON.stringify({...valid, title:"ignored"})),valid);
  for (const raw of [null,"{","null","[]","{}",...[
    {first:null},{pron:1},{trans:null},{size:4},{focus:-1},{focus:1.5},{size:"2"}
  ].map(item=>JSON.stringify({...valid,...item}))]) assert.equal(parseReading(raw),null);
});
