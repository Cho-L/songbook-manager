import test from "node:test";
import assert from "node:assert/strict";
import { addRecording, archiveKey, archiveSummary, asSheet, broadcastLimit, parseArchive, recording, searchRecordings } from "../src/utils/broadcastArchive.ts";
import { broadcastReport } from "../src/utils/broadcastReport.ts";

const track = {title:"밤 하늘", artist:"가수", requester:"private"};
const sheet = {start:1000, end:5000, closed:true, lines:["private"], tracks:[track], chat:"private"};
const item = recording(sheet,5000)!;

test("finished archive keeps only report times and track labels",()=>{
  assert.deepEqual(item,{start:1000,end:5000,tracks:[{title:"밤 하늘",artist:"가수"}]});
  assert.equal(broadcastReport(asSheet(item),[])?.done,1);
  assert.notEqual(archiveKey("a"),archiveKey("b"));
  assert.deepEqual(parseArchive(JSON.stringify([sheet])),[item]);
});
test("only finished or expired sessions with valid tracks can be saved",()=>{
  assert.equal(recording({...sheet,closed:false},5000),null);
  assert.equal(recording({...sheet,closed:false},43201000)?.end,43201000);
  assert.equal(recording({...sheet,tracks:[]},5000),null);
  assert.equal(recording({...sheet,end:999},5000),null);
  assert.equal(recording(sheet,4999),null);
});
test("malformed archives fail closed instead of being replaced",()=>{
  for (const raw of ["{","null","[null]",'[{"start":1}]',JSON.stringify([item,item])]) assert.throws(()=>parseArchive(raw));
  assert.deepEqual(parseArchive(null),[]);
});
test("archive prevents duplicates and never evicts old recordings at capacity",()=>{
  const list = [item];
  assert.equal(addRecording(list,item),list);
  const full = Array.from({length:broadcastLimit},(_,i)=>({...item,start:i}));
  assert.equal(addRecording(full,item),full);
  assert.equal(addRecording(list,{...item,start:2000})[0].start,2000);
});
test("search accepts spacing, case and normalized Japanese artist names",()=>{
  const entry = {...item,tracks:[{title:"Sky",artist:"カナ"}]};
  assert.equal(searchRecordings([item,entry],"밤하늘").length,1);
  assert.equal(searchRecordings([item,entry],"ｶﾅ")[0],entry);
  assert.equal(searchRecordings([entry],"SKY")[0],entry);
  assert.equal(searchRecordings([entry],"no result").length,0);
});
test("recommendations exclude latest set and distinguish artists with identical titles",()=>{
  const latest = {...item,start:3000,tracks:[{title:track.title,artist:"다른 가수"}]};
  const other = {...item,start:2000,tracks:[{title:"첫눈",artist:"가수"}]};
  const stats = archiveSummary([latest,other,{...item,tracks:[track,track]}]);
  assert.equal(stats.unique,3);
  assert.equal(stats.total,4);
  assert.equal(stats.top.count,2);
  assert.equal(stats.pick?.artist,"가수");
  assert.equal(stats.pick?.title,track.title);
  assert.equal(archiveSummary([latest]).pick,undefined);
});
