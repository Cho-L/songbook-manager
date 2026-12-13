import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import test from "node:test";
import { loadSongs, waitForSongRequest } from "./manual/chzzk-live";

function probe() {
  return Object.assign(new EventEmitter(), { close() {} });
}

test("CHZZK rehearsal ignores foreign channels, normal chat and ambiguous matches before one local hit", async () => {
  const socket = probe();
  const songs = loadSongs(JSON.stringify([
    { title: "밤편지", artist: "아이유", titleAliases: ["Through the Night"] },
    { title: "밤편지", artist: "다른 가수" },
  ]));
  const result = waitForSongRequest(socket, "A", songs);
  const chat = { channelId: "A", senderChannelId: "viewer", content: "!신청 Through" };
  socket.emit("CHAT", "{");
  socket.emit("CHAT", { ...chat, channelId: "B" });
  socket.emit("CHAT", { ...chat, content: "밤편지" });
  socket.emit("CHAT", { ...chat, content: "!신청 밤편지" });
  socket.emit("CHAT", { ...chat, content: "!신청 없는곡" });
  assert.equal(socket.listenerCount("CHAT"), 1);
  socket.emit("CHAT", JSON.stringify(chat));
  assert.match(await result, /밤편지 \/ 아이유/);
  assert.equal(socket.listenerCount("CHAT"), 0);
  assert.equal(socket.listenerCount("SYSTEM"), 0);
});

test("CHZZK rehearsal stops on revocation and rejects malformed backup", async () => {
  assert.throws(() => loadSongs("{}"));
  const socket = probe();
  const result = waitForSongRequest(socket, "A", loadSongs());
  socket.emit("SYSTEM", { type: "revoked" });
  await assert.rejects(result, { stage: "chat", status: 403 });
  assert.equal(socket.listenerCount("CHAT"), 0);
});
