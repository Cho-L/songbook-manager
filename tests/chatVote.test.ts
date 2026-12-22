import test from "node:test";
import assert from "node:assert/strict";
import { createChatSongRequestIntake } from "../src/server/chatSongRequest.ts";

test("vote skips catalog, binds book, separates platforms and reports duplicate votes", async () => {
  const bookId = "00000000-0000-4000-8000-000000000001";
  const keys = new Set<string>();
  let lookups = 0;
  const submit = createChatSongRequestIntake([
    { platform: "chzzk", channelId: "x", bookId }, { platform: "soop", channelId: "x", bookId },
  ], { SUPABASE_URL: "https://fixture.invalid", SUPABASE_SERVICE_ROLE_KEY: "fixture" },
  async () => { lookups++; return []; }, async (url, init) => {
    assert.equal(String(url), "https://fixture.invalid/rest/v1/rpc/chat_poll_vote");
    const data = JSON.parse(String(init?.body));
    assert.equal(data.p_book, bookId);
    assert.equal(data.p_choice, 2);
    assert.doesNotMatch(String(init?.body), /nickname|viewer|!투표/);
    if (keys.has(data.p_key)) return Response.json("duplicate");
    keys.add(data.p_key);
    return Response.json("accepted");
  });
  const event = { platform: "soop" as const, channelId: "x", messageTime: Date.now(),
    nickname: "nickname", senderId: "viewer", message: "!투표 2" };
  assert.equal((await submit({ ...event, channelId: "other" })).kind, "unlinked");
  assert.equal((await submit(event)).kind, "voted");
  assert.deepEqual(await submit({ ...event, nickname: "new" }), { kind: "rejected", code: "duplicate_vote" });
  assert.equal((await submit({ ...event, platform: "chzzk" })).kind, "voted");
  assert.equal(lookups, 0);
});
