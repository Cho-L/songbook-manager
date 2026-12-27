import assert from "node:assert/strict";
import test from "node:test";
import { firstRehearsal, firstBroadcastProgress } from "../src/utils/firstBroadcast.ts";
import type { Song } from "../src/types/song.ts";

const track = (id: string, mr: string, lyrics: string) =>
  ({ id, title: id, artist: "테스트", youtubeVideoId: mr, lyrics } as Song);
const timed = "[00:01.00]첫 줄\n[00:03.00]둘째 줄";

test("빈 노래책과 아직 확인하지 않은 접수는 완료로 세지 않는다", () => {
  assert.equal(firstRehearsal([]).target, undefined);
  assert.equal(firstBroadcastProgress(0, false, false), 1);
  assert.equal(firstBroadcastProgress(1, true, false, false), 3);
  assert.equal(firstBroadcastProgress(1, true, true, true), 5);
});
test("서로 다른 곡의 MR과 싱크를 합치거나 일부 싱크로 준비 완료를 표시하지 않는다", () => {
  const songs = [track("a"," ",timed), track("b","demo","[00:01.00]첫 줄\n둘째 줄")];
  assert.deepEqual(firstRehearsal(songs), { target: songs[1], ready:false });
  const ready = track("c","demo",timed);
  assert.deepEqual(firstRehearsal([...songs, ready]), { target:ready, ready:true });
});
