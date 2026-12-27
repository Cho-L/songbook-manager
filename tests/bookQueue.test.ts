import test from "node:test";
import assert from "node:assert/strict";
import { queueLabel, songQueueStatus, songRequestAction } from "../src/utils/bookQueue.ts";
import type { PublicQueue } from "../src/utils/songRequest.ts";

const song = { id: "one", title: "무희", artist: "Vaundy" };
const queue: PublicQueue = {
  accepting: true, pendingCount: 1, pendingSongIds: ["two"],
  queue: [
    { ...song, songId: song.id, status: "playing" },
    { title: "다른 곡", artist: "가수", status: "approved" },
  ],
};

test("재생 대기 수는 재생 중과 확인 대기를 제외한다", () => {
  assert.equal(queueLabel(queue), "신청 접수 중 · 재생 대기 1곡");
  assert.equal(queueLabel({ ...queue, accepting: false }), "접수 마감 · 재생 대기 1곡");
  assert.equal(queueLabel(null), "접수 상태 미확인");
  assert.equal(queueLabel(), "접수 확인 중");
});

test("신청 상태는 곡 ID가 우선이며 예전 기록만 곡명과 가수로 비교한다", () => {
  const status = songQueueStatus(queue);
  assert.equal(status(song), "playing");
  assert.equal(status({ ...song, id: "two" }), "pending");
  assert.equal(status({ ...song, id: "three" }), null);
  assert.equal(status({ id: "three", title: "다른 곡", artist: "가수" }), "queued");
  assert.equal(status({ id: "three", title: "다른 곡", artist: "다른 가수" }), null);
  assert.equal(songQueueStatus(null)(song), null);
});

test("곡 상세에서 접수 중이고 신청 이력이 없는 곡만 신청으로 연결한다", () => {
  const free = { ...song, id: "free" };
  assert.equal(songRequestAction(queue, free).canRequest, true);
  for (const q of [null, undefined, { ...queue, accepting: false }]) {
    assert.equal(songRequestAction(q, free).canRequest, false);
  }
  assert.match(songRequestAction(queue, song).label, /재생 중/);
  assert.match(songRequestAction(queue, { ...song, id: "two" }).label, /확인 대기/);
  assert.match(songRequestAction(queue, { id: "three", title: "다른 곡", artist: "가수" }).label, /재생 대기/);
});
