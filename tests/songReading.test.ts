import { test } from "node:test";
import assert from "node:assert/strict";
import { readingKey, parseReading, changeReading, parseReadingBackup } from "../src/utils/songReading";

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

const original = {size:1,focus:3,pron:true,trans:false,first:false};
test("tabs merge single-field edits, and an edit cannot resurrect a removed song", () => {
  const changed = changeReading(original, { type:"patch", fields:{size:2} });
  const later = changeReading(changed, { type:"patch", fields:{trans:true} });
  assert.deepEqual(later, {...original,size:2,trans:true});
  assert.equal(changeReading(later, {type:"create",value:original}),later);
  assert.equal(changeReading(later,{type:"remove", expected: original}), later);
  const cleared = changeReading(later,{type:"remove", expected: {...original,size:2,trans:true}});
  assert.equal(changeReading(cleared,{type:"patch",fields:{pron:false}}),null);
});
test("backup restores only eligible songs in the same book, rejecting invalid records", () => {
  const entry = {id:"one",value:original};
  const file = {format:"songbook-reading-v1",owner:"book",songs:[entry,{...entry,id:"unknown"}]};
  const parse = (data:unknown) => parseReadingBackup(JSON.stringify(data),"book",new Set(["one"]));
  assert.deepEqual([...parse(file)],[["one",original]]);
  for (const bad of [{owner:"other"},{format:"old"},{songs:[entry,entry]},{songs:[{id:"one",value:{}}]}])
    assert.throws(()=>parse({...file,...bad}));
});

test("delayed size steps build on the latest setting, clamp and respect removal", () => {
  const up = {type:"resize", field:"size", delta:1} as const;
  const twice = changeReading(changeReading(original, up), up);
  assert.deepEqual(twice, {...original, size:3});
  assert.deepEqual(changeReading(twice, up), twice);
  assert.deepEqual(changeReading(twice, {...up, field:"focus", delta:-1}), {...original, size:3, focus:2});
  assert.equal(changeReading({...original, size:0}, {...up, delta:-1})?.size, 0);
  assert.equal(changeReading(null, up), null);
});
