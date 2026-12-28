import assert from "node:assert/strict";
import test from "node:test";
import {editSettings,sameSettings} from "../src/utils/requestDraft.ts";

const initial = {accepting:false,maxQueue:30,perUserMax:2};
test("reverting an edit releases the baseline",()=>{
  const draft = editSettings(initial,null,{accepting:true});
  assert.equal(editSettings(initial,draft,{accepting:false}),null);
  assert.equal(initial.accepting,false);
});
test("a refresh from another tab cannot silently rebase edits",()=>{
  const draft = editSettings(initial,null,{maxQueue:40});
  const remote = {...initial,accepting:true};
  const next = editSettings(remote,draft,{perUserMax:3})!;
  assert.equal(sameSettings(next.base,remote),false);
  assert.equal(next.value.maxQueue,40);
  assert.equal(next.value.perUserMax,3);
  assert.equal(sameSettings(next.base,{...initial}),true);
});
