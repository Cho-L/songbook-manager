import {test} from "node:test";
import assert from "node:assert/strict";
import { playbackCoverage, readPlays, savePlay, removePlay, autoRecordEnabled, setAutoRecord, directRows } from "../src/utils/directPerformances";
import { performanceReport } from "../src/utils/performanceReport";
import { songHistory } from "../src/utils/historyPicks";
import type { Song } from "../src/types/song";

test("require distinct continuous playback, not seeking, loops or duplicate ends", () => {
  const meter = playbackCoverage();
  meter.add(0,20,20);
  meter.add(20,85,1);
  meter.add(85,100,15);
  meter.add(0,20,20);
  meter.add(0,20,20);
  assert.equal(meter.finish(100),false);
  meter.add(0,30,30);
  meter.add(45,85,40);
  assert.equal(meter.finish(100),true);
  assert.equal(meter.finish(100),false);
  assert.equal(meter.finish(0),false);
  meter.add(0,69,69);
  assert.equal(meter.finish(100),false);
});
test("local owner histories expire, are removable and contain only time and song id", () => {
  const memory = new Map<string,string>();
  Object.defineProperty(globalThis,"localStorage",{configurable:true,value:{
    getItem:(k:string)=>memory.get(k)??null,setItem:(k:string,v:string)=>memory.set(k,v),removeItem:(k:string)=>memory.delete(k),
  }});
  Object.defineProperty(globalThis,"window",{configurable:true,value:new EventTarget()});
  const now = Date.now();
  assert.equal(savePlay("a","id",now),true);
  assert.equal(savePlay("a","id",now+59999),false);
  assert.deepEqual(readPlays("b",now),[]);
  assert.deepEqual(readPlays("a",now),[{songId:"id",time:now}]);
  setAutoRecord("a",false);
  assert.equal(autoRecordEnabled("a"),false);
  assert.equal(autoRecordEnabled("b"),true);
  removePlay("a",{songId:"id",time:now});
  assert.deepEqual(readPlays("a",now),[]);
  savePlay("a","id",now);
  assert.deepEqual(readPlays("a",now+30*86400000),[]);
});
test("Korean midnight boundary, distinct songs, no audience inflation, no private data on cards", () => {
  const now = Date.parse("2026-12-20T15:01Z");
  const song: Song = {id:"s",title:"A",artist:"B",ownerId:"owner",tags:[],favorite:false,createdAt:"",updatedAt:""};
  const plays = [{songId:"s",time:now},{songId:"s",time:now-120000},{songId:"gone",time:now}];
  assert.deepEqual(directRows(plays,[song],"other"),[]);
  const direct = directRows(plays,[song],"owner");
  assert.equal(direct.length,2);
  const request = {...direct[0], source:"web" as const, requesterName:"private"};
  const report = performanceReport([request,{...request,status:"rejected"}],direct,now,1);
  assert.equal(report.card.total,2);
  assert.equal(report.card.unique,1);
  assert.equal(report.card.done,1);
  assert.equal(report.requested,1);
  assert.equal(JSON.stringify(report).includes("private"),false);
  assert.equal(performanceReport([request],direct,now,7).card.total,3);
  assert.deepEqual(songHistory([...direct,request],now).counts.get("s"),{requests:1,completed:3,last:now});
});
