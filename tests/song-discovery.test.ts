import test from "node:test";
import assert from "node:assert/strict";
import { discoveryTitles, lookupIdentity, songChoices } from "../src/lyrics/songDiscovery";
import type { Song } from "../src/types/song";

const row = (artist: string, title = "무희") => ({ title, artist, id: artist, source: "test" });

test("title alone offers known spellings, other artists and separate recording versions", () => {
  const options = songChoices("무희", "", [], [
    row("다른 가수"), row("다른 가수"), row("Vaundy"), row("Vaundy", "무희 (Live)"),
    row("커버 가수", "무희 - Cover"), row("다른 가수", "무희의 밤"), row(""),
  ]);
  assert.deepEqual(options.map(o => [o.title, o.artist]), [
    ["무희", "Vaundy"], ["무희", "다른 가수"], ["무희 (Live)", "Vaundy"], ["무희 - Cover", "커버 가수"],
  ]);
  const id = lookupIdentity(options[0]);
  assert.equal(id.videoQuery, "踊り子 Vaundy カラオケ");
  assert.ok(id.accepts(row("Vaundy", "踊り子")));
  assert.ok(!id.accepts(row("다른 가수")));
  assert.ok(!id.accepts(row("Vaundy", "踊り子 (Live)")));
  assert.ok(!lookupIdentity(options[1]).accepts(row("다른 가수", "踊り子")));
  assert.ok(!lookupIdentity(options[2]).accepts(row("Vaundy")));
});

test("saved track and entered artist take precedence over an unrelated dictionary hit", () => {
  const songs = [{ title: "무희", artist: "다른 가수" }] as Song[];
  assert.equal(songChoices("무희", "", songs, [row("다른 가수")])[0].artist, "다른 가수");
  assert.equal(songChoices("무희", "다른 가수", songs, [row("Vaundy")]).length, 1);
  assert.equal(songChoices("무희", "없는 가수", songs, []).length, 0);
  assert.equal(songChoices("무희", "", [{ title: "踊り子", artist: "바운디" }] as Song[], [])[0].source, "내 노래책");
});

test("unknown titles can be entered manually and artist matching keeps joint credits separate", () => {
  assert.deepEqual(songChoices("새 노래", "", [], []), []);
  assert.equal(songChoices("무희", "", [], [row("Vaundy & Artist")]).length, 2);
  assert.equal(songChoices("레몬", "", [], [])[0].alternate, "Lemon");
});

test("title-only native search keeps namesakes and collapses repeated artist credits", () => {
  assert.deepEqual(discoveryTitles("무희"), ["무희", "踊り子"]);
  assert.deepEqual(discoveryTitles("踊り子"), ["踊り子"]);
  assert.deepEqual(discoveryTitles("레몬"), ["레몬", "Lemon"]);
  const rows = ["Vaundy", "Akina Nakamori", "中森明菜", "Kozo Murashita"].map(a => row(a, "踊り子"));
  const options = songChoices("무희", "", [], rows);
  assert.deepEqual(options.map(c => c.title), ["무희", "踊り子", "踊り子"]);
  assert.ok(lookupIdentity(options[1]).accepts(rows[2]));
  assert.ok(!lookupIdentity(options[1]).accepts(rows[0]));
  assert.ok(!lookupIdentity(options[1]).accepts(rows[3]));
  assert.equal(songChoices("무희", "나카모리 아키나", [], rows).length, 1);
});
