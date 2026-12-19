import test from "node:test";
import assert from "node:assert/strict";
import { defaultStudioConfig } from "../src/utils/overlayStudio.ts";
import { keepBroadcastOptions, looks, parseSet, setKey, storedSet, styleSet } from "../src/utils/obsSets.ts";
import { encodeTracks, presetTracks } from "../src/utils/lyricTracks.ts";

function baseline() {
  return { song: defaultStudioConfig("song"), lyrics: defaultStudioConfig("lyrics"), queue: defaultStudioConfig("queue") };
}

test("방송 디자인은 기존 가사 순서와 화면 크기, 신청자 숨김을 유지한다", () => {
  const base = baseline();
  base.lyrics.overlay.lyricsTracks = encodeTracks(presetTracks("triple"));
  base.queue.queue.req = false;
  base.song.overlay.showRequester = false;
  base.song.box.w = 1460;
  for (const look of looks) {
    const next = styleSet(base, look);
    assert.equal(next.song.overlay.accent, look.accent);
    assert.equal(next.lyrics.overlay.lyricsTracks, base.lyrics.overlay.lyricsTracks);
    assert.equal(next.queue.queue.ac, "#" + look.accent);
    assert.equal(next.song.box.w, 1460);
    assert.equal(next.queue.queue.req, false);
    assert.equal(next.song.overlay.showRequester, false);
    assert.deepEqual(storedSet(parseSet(storedSet(next))!), storedSet(next));
  }
  assert.equal(base.queue.box.borderW, 0);
});

test("이전 프리셋이 신청자를 공개하거나 대기 및 종료 문구를 바꾸지 않는다", () => {
  const live = baseline();
  live.song.overlay.showRequester = false;
  live.queue.queue.req = false;
  live.song.overlay.idleText = "잠시 후";
  live.lyrics.overlay.endText = "다음 방송에서";
  const next = keepBroadcastOptions(baseline(), live);
  assert.equal(next.song.overlay.showRequester, false);
  assert.equal(next.queue.queue.req, false);
  assert.equal(next.song.overlay.idleText, "잠시 후");
  assert.equal(next.lyrics.overlay.endText, "다음 방송에서");
});

test("저장 형식은 노래책마다 분리되고 누락된 종류와 임의 키를 거른다", () => {
  assert.notEqual(setKey("a"), setKey("b"));
  assert.equal(parseSet({ ...baseline(), queue: null }), null);
  const input = { ...baseline(), liveKey: "fake-key" };
  Object.assign(input.song.overlay, { secret: "fake-key" });
  input.queue.box.w = 99999;
  const result = parseSet(input)!;
  assert.equal(result.queue.box.w, 3840);
  assert.ok(!JSON.stringify(storedSet(result)).includes("fake-key"));
});
