import test from "node:test";
import assert from "node:assert/strict";
import { createChatSongRequestIntake } from "../src/server/chatSongRequest.ts";
import type { Song } from "../src/types/song.ts";

const books = ["a", "b", "c", "d"].map((suffix) => `10000000-0000-4000-8000-00000000000${suffix}`);
const bindings = [
  { platform: "chzzk", channelId: "channel-1", bookId: books[0] },
  { platform: "chzzk", channelId: "channel-2", bookId: books[1] },
  { platform: "soop", channelId: "channel-1", bookId: books[2] },
  { platform: "soop", channelId: "channel-2", bookId: books[3] },
] as const;
const catalog: Song[] = books.map((ownerId, index) => ({
  id: `20000000-0000-4000-8000-00000000000${index}`, ownerId, title: "밤편지", artist: "아이유",
  tags: [], favorite: false, createdAt: "", updatedAt: "2026-12-10T10:00:00.123456Z",
}));
const env = { SUPABASE_URL: "https://fixture.invalid", SUPABASE_SERVICE_ROLE_KEY: "fixture-only" };
const request = { messageTime: Date.now(), senderId: "viewer-42", nickname: "별빛", message: "!신청 밤편 / IU" };

test("four channels send the same command to four separate songbooks", async () => {
  const writes: Record<string, string>[] = [];
  const reads: string[] = [];
  const ingest = createChatSongRequestIntake(bindings, env, async (book) => {
    reads.push(book);
    return catalog;
  }, async (url, init) => {
    const body = JSON.parse(String(init?.body));
    assert.equal(String(url), "https://fixture.invalid/rest/v1/rpc/submit_verified_chat_song_request");
    assert.equal(body.p_song_updated_at, catalog[0].updatedAt);
    assert.equal(body.p_message_time, request.messageTime);
    writes.push(JSON.parse(String(init?.body)));
    return Response.json({ ok: true, status: "approved", id: `request-${writes.length}` });
  });
  for (const { platform, channelId } of bindings) {
    assert.equal((await ingest({ ...request, platform, channelId })).kind, "approved");
  }
  assert.deepEqual(reads, books);
  assert.deepEqual(writes.map((row) => row.p_book_id), books);
  assert.deepEqual(writes.map((row) => row.p_song_id), catalog.map((song) => song.id));
  assert.deepEqual(writes.map((row) => row.p_source), ["chzzk", "chzzk", "soop", "soop"]);
  assert.equal(new Set(writes.map((row) => row.p_key)).size, 4);
  assert.equal(JSON.stringify(writes).includes(request.senderId), false);
  assert.equal(JSON.stringify(writes).includes(request.message), false);
});

test("unlinked, ambiguous and wrong-book requests never touch the queue", async () => {
  const ingest = createChatSongRequestIntake(bindings, env, async () => [
    ...catalog.slice(1),
    { ...catalog[1], id: "live", title: "밤편지 (Live)" },
  ], async () => assert.fail("The queue must not be written"));
  const event = { ...request, platform: "chzzk" as const, channelId: "channel-1" };
  assert.deepEqual(await ingest(event), { kind: "not-found" });
  assert.deepEqual(await ingest({ ...event, channelId: "channel-2" }), { kind: "ambiguous", matches: 2 });
  assert.deepEqual(await ingest({ ...event, channelId: "elsewhere" }), { kind: "unlinked" });
  assert.deepEqual(await ingest({ ...event, message: "안녕하세요" }), { kind: "ignored" });
  assert.throws(() => createChatSongRequestIntake([...bindings, bindings[0]], env, async () => []), /duplicate/);
});

test("legacy RPC success without confirmation stays pending", async () => {
  const ingest = createChatSongRequestIntake(bindings, env, async () => catalog,
    async () => Response.json({ ok: true, id: "legacy" }));
  assert.deepEqual(await ingest({ ...request, platform: "soop", channelId: "channel-1" }),
    { kind: "pending", id: "legacy" });
});
