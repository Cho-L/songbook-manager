import test from "node:test";
import assert from "node:assert/strict";
import { inspectionSummary, selectionMessage } from "../src/utils/prepOverview";

const song = {
  emptyBook: false, loading: false, error: null, playlist: false, selectedId: "song",
  listsFailed: false, listsLoaded: false, listFound: false, entries: undefined, count: 1,
};

test("single song rehearsal does not require playlists and never opens stale or absent songs", () => {
  assert.equal(selectionMessage({ ...song, listsFailed: true }), undefined);
  assert.match(selectionMessage({ ...song, loading: true })!, /불러오는 중/);
  assert.match(selectionMessage({ ...song, error: "offline", emptyBook: true })!, /못했어요/);
  assert.match(selectionMessage({ ...song, emptyBook: true, count: 0 })!, /등록한 곡/);
  assert.match(selectionMessage({ ...song, selectedId: null })!, /한 곡부터/);
  assert.match(selectionMessage({ ...song, count: 0 })!, /찾지 못/);
});

test("playlist selection distinguishes missing, loading, failed and empty lists", () => {
  const list = { ...song, playlist: true, listsLoaded: true, listFound: true };
  assert.match(selectionMessage({ ...list, listFound: false })!, /찾지 못/);
  assert.match(selectionMessage(list)!, /순서 확인/);
  assert.match(selectionMessage({ ...list, entries: null })!, /불러오지 못/);
  assert.match(selectionMessage({ ...list, entries: [], count: 0 })!, /없는 목록/);
  assert.equal(selectionMessage({ ...list, entries: ["song"] }), undefined);
});

test("song check reports issues per song and distinguishes manual accompaniment", () => {
  const missing = { issues: ["MR 없음", "가사 없음"], external: false };
  const external = { issues: [], external: true };
  assert.equal(inspectionSummary([missing]), "MR 없음 · 가사 없음");
  assert.equal(inspectionSummary([missing, external]), "2곡 중 1곡 확인 필요");
  assert.match(inspectionSummary([external]), /외부 반주/);
  assert.doesNotMatch(inspectionSummary([]), /완료/);
});
