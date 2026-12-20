import { test } from "node:test";
import assert from "node:assert/strict";
import { dayMs, mergePlays, performanceTrend, periodStart } from "../src/utils/performanceArchive";

test("server copy wins for a duplicate, without hiding a different song or an encore", () => {
  const cloud = [{songId:"a", time:120000}];
  const local = [{songId:"a",time:120000},{songId:"a",time:60001},{songId:"b",time:120000},{songId:"a",time:180000}];
  const merged = mergePlays(local,cloud);
  assert.deepEqual(merged,[cloud[0],local[2],local[3]]);
  assert.equal(merged[0],cloud[0]);
  assert.equal(local.length,4);
  assert.equal(cloud.length,1);
});

test("Korean midnight boundaries: nonoverlapping 30-day windows, distinct songs and days", () => {
  const now = Date.parse("2026-12-20T15:00:00Z");
  const start = periodStart(now,90);
  assert.equal(start,now-89*dayMs);
  const times = [start-1,start,start+30*dayMs-1,start+30*dayMs,start+60*dayMs-1,start+60*dayMs,now,now+1];
  const rows = times.map(time=>({time,songId:"a"}));
  rows.push({time:now,songId:"b"});
  assert.deepEqual(performanceTrend(rows,now),[
    { count:2,unique:1,days:2 },{ count:2,unique:1,days:2 },{ count:3,unique:2,days:2 },
  ]);
});
