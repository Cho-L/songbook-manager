import assert from "node:assert/strict";
import test from "node:test";
import { requestStats } from "../src/utils/requestStats";
import { recapData, shorten } from "../src/utils/requestRecap";

test("recap uses Korean calendar dates across years and only exposes summary fields", () => {
  const now = Date.parse("2026-12-31T15:00:00Z");
  const row = { songId:"private-id", source:"soop", status:"done", requestedAt:new Date(now).toISOString(),
    title:"밤", artist:"별", requesterName:"private-name", message:"private-chat" } as const;
  const stats = requestStats([row],7,now);
  const card = recapData(stats,now,true);
  assert.equal(card.period,"2026.12.26 – 2027.01.01");
  assert.equal(card.total,1);
  assert.equal(card.done,1);
  assert.deepEqual(card.top,[{title:"밤",artist:"별",count:1}]);
  assert.doesNotMatch(JSON.stringify(card),/private|soop|requester|channels/);
  assert.match(card.scope,/500건/);
  assert.match(card.scope,/취소 및 거절 포함/);
  assert.doesNotMatch(recapData(stats,now,false).scope,/500건/);
  assert.equal(recapData(requestStats([],30,now),now,false).period,"2026.12.03 – 2027.01.01");
});

test("recap titles collapse whitespace and truncate at grapheme boundaries",()=>{
  assert.equal(shorten("  가  나\n다 ",()=>true),"가 나 다");
  assert.equal(shorten("👩‍🎤가나다",s=>s.length<=6),"👩‍🎤…");
  assert.equal(shorten("가나다라마",s=>s.length<=3),"가나…");
});
