import test from "node:test";
import assert from "node:assert/strict";
import { requestStats, weeklyReport, type StatRow } from "../src/utils/requestStats";
import { DEFAULT_BOOK_DESIGN, STAGE_THEMES, isStageBackdrop } from "../src/types/bookDesign";
import { getBookAppearance } from "../src/utils/bookAppearance";
import { hasLowTextContrast } from "../src/utils/color";
import { existsSync } from "node:fs";

const now = Date.parse("2026-12-31T15:01:00Z");
const row: StatRow = { songId:"1", title:"별빛", artist:"가수", source:"soop", status:"done", requestedAt:new Date(now).toISOString() };

test("Korean calendar day boundary, future, invalid and prior dates", () => {
  const rows = [row, ...["2026-12-25T15:00:00Z","2026-12-25T14:59:59Z","2026-12-31T15:01:01Z","bad"].map(requestedAt => ({ ...row, requestedAt }))];
  const week = requestStats(rows,7,now);
  assert.equal(week.total,2);
  assert.deepEqual(week.daily[0], {date:"12/26",count:1});
  assert.deepEqual(week.daily[6], {date:"1/1",count:1});
  assert.equal(requestStats(rows,30,now).total,3);
});

test("separate same-title songs, include all statuses but count only completed requests as done", () => {
  const stats = requestStats([row,{...row,status:"pending",source:"web"},
    {...row,songId:"2",status:"rejected",source:"chzzk"}, {...row,songId:null,status:"canceled"}],7,now);
  assert.deepEqual([stats.total,stats.unique,stats.done,stats.waiting],[4,3,1,1]);
  assert.deepEqual(stats.channels,{web:1,soop:2,chzzk:1,admin:0});
  assert.equal(stats.top[0].count,2);
  assert.deepEqual(requestStats([],7,now).top,[]);
});

test("eleven local stage illustrations with readable palettes, preserving custom fields", () => {
  assert.equal(new Set(STAGE_THEMES.map(t=>t.look.backdrop)).size,11);
  for (const {look} of STAGE_THEMES) {
    const book = {...DEFAULT_BOOK_DESIGN,title:"노래",songDisplay:"card" as const,...look};
    assert.equal(book.title,"노래");
    assert.equal(book.songDisplay,"card");
    assert.ok(!hasLowTextContrast(book.textColor,book.backgroundColor));
    assert.ok(!hasLowTextContrast(book.accentColor,book.backgroundColor));
    assert.ok(isStageBackdrop(book.backdrop));
    assert.ok(existsSync(new URL("../public/stage/"+book.backdrop+".svg",import.meta.url)));
    assert.ok(getBookAppearance(book).backgroundImage?.includes("/stage/"+book.backdrop+".svg"));
  }
  assert.equal(getBookAppearance(DEFAULT_BOOK_DESIGN).backgroundImage,undefined);
  assert.equal(isStageBackdrop("../invalid"),false);
});

test("weekly report compares completed KST weeks, using separate demand and completion dates", () => {
  const first = "2026-12-24T15:00:00Z";
  const previous = "2026-12-17T15:00:00Z";
  const current = {...row,requestedAt:first};
  const earlier = {...row,songId:"2",title:"봄",requestedAt:previous,doneAt:first};
  const direct = {...earlier,source:"admin" as const,requestedAt:first};
  const report = weeklyReport([row,earlier,current,{...current,status:"approved"},
    {...current,status:"playing"},{...current,status:"rejected"},{...current,status:"pending"},
    {...current,status:"canceled"},{...current,source:"admin"},{...current,requestedAt:"bad"}],
    [direct,{...direct,doneAt:"2026-12-31T15:00:00Z"}],now);
  assert.equal(report.period,"12/25 – 12/31");
  assert.deepEqual([report.total,report.previous],[3,1]);
  assert.equal(report.requested?.title,"별빛");
  assert.equal(report.performed?.title,"봄");
  assert.equal(report.performed?.count,2);
});

test("weekly report omits uncertain comparisons, separates same titles and never passes through viewer data", () => {
  const current = {...row,requestedAt:"2026-12-26T15:00:00Z",nickname:"private"};
  const tied = weeklyReport([current,{...current,songId:"2"}],[],now);
  assert.equal(tied.requested?.ties,1);
  assert.equal(tied.previous,null);
  assert.equal(tied.performed,null);
  assert.ok(!JSON.stringify(tied).includes("private"));
  const previous = {...row,requestedAt:"2026-12-17T15:00:00Z"};
  const capped = weeklyReport([previous,...Array(500).fill(current)],[],now);
  assert.equal(capped.previous,null);
  assert.equal(capped.total,499);
  assert.equal(weeklyReport([],[],now).total,0);
});
