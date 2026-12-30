import { test } from "node:test";
import assert from "node:assert/strict";
import { preflight, captionCheck } from "../src/utils/preflight";
import { encodeTracks, presetTracks, type TrackPreset } from "../src/utils/lyricTracks";
import type { Song } from "../src/types/song";

const song: Song = { id:"test", ownerId:"book", title:"test", artist:"test", favorite:false,
  createdAt:"", updatedAt:"", tags:[], lyrics:"[00:01]テスト\n{발음} 테스트\n[00:02]二\n{번역} 둘" };
const config = (id: TrackPreset) => ({lyricsTracks:encodeTracks(presetTracks(id)), lyricsPron:"off" as const});

test("only gaps with no visible caption require review", () => {
  const check = preflight(song, config("pron"), true);
  assert.deepEqual(check.captions, {blank:[1], partial:[]});
  assert.deepEqual(check.issues, ["자막 공백 1줄"]);
  assert.deepEqual(preflight(song, config("trans")).captions?.blank,[0]);
  assert.deepEqual(preflight(song, config("triple"),true).issues, []);
  assert.deepEqual(preflight(song, config("triple")).captions?.partial,[0,1]);
});
test("hidden tracks, empty original lines and unknown settings never cause a warning", () => {
  assert.deepEqual(captionCheck([{text:" "},{text:"x"}],config("original")),{blank:[],partial:[]});
  assert.equal(preflight(song).captions, undefined);
  assert.deepEqual(preflight(song,{lyricsTracks:"broken",lyricsPron:"on"}).captions,{blank:[],partial:[1]});
});
test("external accompaniment must be confirmed and cannot clear incomplete sync", () => {
  assert.deepEqual(preflight(song).issues,["MR 없음"]);
  assert.deepEqual(preflight(song,undefined,true).issues,[]);
  assert.equal(preflight({...song, youtubeVideoId:"video"}, undefined,true).external,false);
  assert.deepEqual(preflight({...song, lyrics:"[00:01]one\ntwo"},undefined,true).issues,["MR 없음","일부만 싱크"]);
});
