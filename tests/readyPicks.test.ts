import { test } from "node:test";
import assert from "node:assert/strict";
import { preflight } from "../src/utils/preflight";
import { pickStatus, pickPage } from "../src/utils/readyPicks";
import { encodeTracks, presetTracks } from "../src/utils/lyricTracks";
import type { Song } from "../src/types/song";

const base: Song = { ownerId: "host", id: "a", artist: "sample", title: "sample", favorite: false,
  createdAt: "", updatedAt: "", tags: [], youtubeVideoId: "video", lyrics: "[00:01]연습 구간" };
const config = { lyricsTracks: encodeTracks(presetTracks("original")), lyricsPron: "off" as const };

test("readiness distinguishes unverified settings, invisible lines and incomplete captions", () => {
  const status = (preset: "pron" | "triple" | "original") =>
    pickStatus(preflight(base, { ...config, lyricsTracks: encodeTracks(presetTracks(preset)) }));
  assert.equal(status("original").rank, 0);
  assert.ok(status("pron").labels.includes("자막 공백 1줄"));
  assert.ok(status("triple").labels.includes("일부 자막 없음 1줄"));
  assert.equal(status("triple").rank, 1);
  assert.equal(status("pron").rank, 2);
  assert.ok(pickStatus(preflight(base)).labels.includes("OBS 설정 미확인"));
});

test("external backing requires confirmation and full sync", () => {
  const external = { ...base, youtubeVideoId: undefined };
  assert.ok(pickStatus(preflight(external, config)).labels.includes("외부 반주 확인 필요"));
  assert.equal(pickStatus(preflight(external, config, true)).rank, 0);
  assert.equal(pickStatus(preflight({ ...external, lyrics: "연습" }, config, true)).rank, 2);
});

test("smart pages inspect bounded groups without losing songs or changing other modes", () => {
  const picks = Array.from({ length: 1000 }, (_, i) => ({ song: { ...base, id: String(i), lyrics: i % 2 ? base.lyrics : "" } }));
  let reads = 0;
  const inspect = (song: Song) => { reads++; return preflight(song, config); };
  assert.deepEqual(pickPage(picks, 0, true, inspect).map(p => p.song.id), ["1", "3", "5"]);
  assert.equal(reads, 12);
  assert.equal(pickPage(picks, 0, false, inspect)[0].song.id, "0");
  assert.equal(reads, 13);
  const ids = Array.from({length: 5}, (_, i) => pickPage(picks.slice(0, 14), i, true, inspect)).flat().map(p => p.song.id);
  assert.deepEqual(ids, ["1","3","5","7","9","11","0","2","4","6","8","10","13","12"]);
});
