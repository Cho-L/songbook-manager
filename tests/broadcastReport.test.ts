import assert from "node:assert/strict";
import test from "node:test";
import { append, type Sheet } from "../src/utils/broadcastChapters.ts";
import { reportRange, broadcastReport } from "../src/utils/broadcastReport.ts";
import type { StatRow } from "../src/utils/requestStats.ts";

const start = Date.parse("2026-12-31T14:30:00Z");
const end = start+3600000;
const sheet:Sheet = {start,end,closed:true,tracks:[{title:"첫눈",artist:"하루"}],lines:["00:00 private-note"]};
const request = {songId:"private-id",title:"무희",artist:"Vaundy",source:"soop",status:"approved",
  requestedAt:new Date(start).toISOString(), requesterName:"private-name",message:"private-text"} as const;
const at = (time:number):StatRow=>({...request,requestedAt:new Date(time).toISOString()});
test("broadcast uses recording boundaries across midnight, never exposes IDs or chat",()=>{
  const card = broadcastReport(sheet,[at(start-1),request,at(end),at(end+1),{...request,source:"admin"},
    {...request,status:"canceled"},{...request,status:"rejected"},{...request,requestedAt:"bad"}]);
  assert.equal(card?.period,"2026.12.31 23:30 – 2027.01.01 00:30");
  assert.equal(card?.total,2);
  assert.deepEqual(card?.top,[{title:"무희",artist:"Vaundy",count:2}]);
  assert.doesNotMatch(JSON.stringify(card),/private|soop/);
});
test("no requests, failed lookup and partial data are distinct",()=>{
  assert.equal(broadcastReport(sheet,[])?.metrics?.[2][1],"0건");
  assert.equal(broadcastReport(sheet,null)?.metrics?.[2][1],"미확인");
  assert.equal(broadcastReport(sheet,[])?.top[0].title,"첫눈");
  const limited = broadcastReport(sheet,Array(501).fill(request));
  assert.equal(limited?.total,500);
  assert.match(limited!.scope,/500건/);
  assert.deepEqual(broadcastReport({...sheet,tracks:[]},[])?.top,[]);
});
test("legacy records stay usable without inventing timestamps or parsing free text",()=>{
  assert.equal(reportRange({...sheet,tracks:undefined}),null);
  assert.equal(reportRange({...sheet,end:undefined}),null);
  assert.equal(reportRange({...sheet,end:start-1}),null);
  assert.equal(reportRange({...sheet,closed:false})?.end,start+43200000);
  const live = {...sheet,closed:false,tracks:[]};
  const first = append(live,start+5000,"첫눈","하루");
  assert.deepEqual(first.tracks,sheet.tracks);
  assert.equal(append(first,start+5000,"첫눈","하루").tracks?.length,1);
  assert.equal(append(first,start+50000,"첫눈","하루").tracks?.length,2);
});
