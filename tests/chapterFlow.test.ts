import test from "node:test";
import assert from "node:assert/strict";
import { appendExternal } from "../src/utils/broadcastChapters.ts";
import { archiveFinishedShow, broadcastLimit } from "../src/utils/broadcastArchive.ts";

const sheet = { start: 1, lines: ["00:00 시작"], tracks: [], closed: false };
test("external lyrics require opt-in and do not duplicate resets or closed recordings", () => {
  assert.equal(appendExternal(sheet, 2000, "A","B"), sheet);
  const first = appendExternal({...sheet, externalLyrics:true}, 2000, "A","B");
  assert.equal(first.tracks?.length,1);
  assert.equal(appendExternal(first, 5000, "A","B"), first);
  const next = appendExternal(first, 6000, "A","C");
  assert.equal(next.tracks?.length,2);
  const ended = {...next,closed:true};
  assert.equal(appendExternal(ended, 9000, "D","B"), ended);
});

const done = {...sheet,closed:true,end:100,tracks:[{title:"A",artist:"B"}]};
test("finish stores only selection data and never replaces an earlier entry", () => {
  let raw = "[]";
  const store = {getItem:()=>raw,setItem:(_:string,value:string)=>{raw=value;}};
  assert.equal(archiveFinishedShow(doneKey,done,101,store),"saved");
  assert.equal(archiveFinishedShow(doneKey,done,101,store),"saved");
  assert.equal(archiveFinishedShow(doneKey,{...done,end:99},101,store),"conflict");
  assert.deepEqual(JSON.parse(raw),[{start:1,end:100,tracks:done.tracks}]);
});
const doneKey = "sample";
test("reject full, corrupted and concurrently modified archives without writing", () => {
  const fail = () => assert.fail("unexpected write");
  const full = Array.from({length:broadcastLimit},(_,i)=>({...done,start:i+2}));
  assert.equal(archiveFinishedShow(doneKey,done,101,{getItem:()=>JSON.stringify(full),setItem:fail}),"full");
  assert.throws(()=>archiveFinishedShow(doneKey,done,101,{getItem:()=>"invalid",setItem:fail}));
  let before = true;
  assert.equal(archiveFinishedShow(doneKey,done,101,{getItem:()=>{if(before){before=false;return null;}return "[]";},setItem:fail}),"conflict");
});
