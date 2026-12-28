import { test } from "node:test";
import assert from "node:assert/strict";
import { planCandidates, planSetlist, songStrain, swapSong, type StrainMap, type VoiceCondition } from "../src/utils/setlistPlan";
import type { Song } from "../src/types/song";

const now = Date.parse("2026-12-20T00:00:00Z");
const ago = (days: number) => new Date(now - days * 86400000).toISOString();
function seeded(seed: number) {
  return () => { seed = (seed * 1664525 + 1013904223) % 4294967296; return seed / 4294967296; };
}
const make = (id: string, difficulty?: number, artist = id): Song => ({
  id, ownerId: "own", title: id, artist, tags: [], favorite: false, difficulty, createdAt: "", updatedAt: "",
});
const book = (easy: number, medium: number, hard: number) => [
  ...Array.from({ length: easy }, (_, i) => make(`e${i}`, 1)),
  ...Array.from({ length: medium }, (_, i) => make(`m${i}`, 3)),
  ...Array.from({ length: hard }, (_, i) => make(`h${i}`, 5)),
];
const pool = (songs: Song[], rows: Parameters<typeof planCandidates>[2] = [], strains: StrainMap = {}) => planCandidates(songs, "own", rows, strains, now);

test("every condition keeps hard songs apart, never first two or last, with no duplicates", () => {
  for (const condition of ["good", "normal", "tired"] as VoiceCondition[])
    for (const [e, m, h] of [[10, 10, 10], [1, 1, 10], [0, 3, 20], [0, 0, 8], [3, 0, 1], [40, 0, 0]])
      for (const minutes of [30, 60, 120, 180])
        for (let seed = 0; seed < 25; seed++) {
          const { items, target } = planSetlist(pool(book(e, m, h)), { condition, minutes, minutesPerSong: 5, random: seeded(seed) });
          const at = items.flatMap((x, i) => x.strain === 3 ? [i] : []);
          assert.ok(items.length <= target);
          assert.equal(new Set(items.map(x => x.song.id)).size, items.length);
          if (at.length) assert.ok(at[0] >= 2 && at.at(-1)! < items.length - 1, JSON.stringify({ condition, e, m, h, minutes, at, n: items.length }));
          at.slice(1).forEach((x, i) => assert.ok(x - at[i] >= 3));
          if (condition === "tired") assert.equal(at.length, 0);
        }
});

test("fills the requested time when enough songs exist and starts with an easy song", () => {
  for (const condition of ["good", "normal", "tired"] as VoiceCondition[]) {
    const { items, target } = planSetlist(pool(book(10, 10, 10)), { condition, minutes: 60, minutesPerSong: 5, random: seeded(3) });
    assert.equal(target, 12);
    assert.equal(items.length, 12);
    assert.equal(items[0].strain, 1);
  }
  const hard = (c: VoiceCondition) => planSetlist(pool(book(10, 10, 10)), { condition: c, minutes: 60, minutesPerSong: 5, random: seeded(3) }).items.filter(x => x.strain === 3).length;
  assert.ok(hard("good") > hard("normal") && hard("normal") > 0);
});

test("tired voice uses easy songs first and stays short instead of adding hard ones", () => {
  const plan = planSetlist(pool(book(3, 2, 20)), { condition: "tired", minutes: 60, minutesPerSong: 5, random: seeded(1) });
  assert.equal(plan.items.length, 5);
  assert.equal(plan.skippedHard, 20);
  const easyOnly = planSetlist(pool(book(12, 12, 0)), { condition: "tired", minutes: 60, minutesPerSong: 5, random: seeded(1) });
  assert.ok(easyOnly.items.every(x => x.strain === 1));
});

test("songs sung this week come back only when the book runs short; queued songs never do", () => {
  const songs = [make("a", 1), make("b", 1), make("c", 1), make("queued", 1), make("playing", 1)];
  const done = { songId: "a", source: "web" as const, status: "done" as const, requestedAt: ago(2), doneAt: ago(1) };
  const rows = [done, { ...done, songId: "queued", status: "approved" as const }, { ...done, songId: "playing", status: "playing" as const }];
  const short = planSetlist(pool(songs, rows), { condition: "normal", minutes: 10, minutesPerSong: 5, random: seeded(2) });
  assert.deepEqual(short.items.map(x => x.song.id).sort(), ["b", "c"]);
  const all = planSetlist(pool(songs, rows), { condition: "normal", minutes: 60, minutesPerSong: 5, random: seeded(2) });
  assert.deepEqual(all.items.map(x => x.song.id).sort(), ["a", "b", "c"]);
  assert.equal(all.items.find(x => x.song.id === "a")?.recent, true);
});

test("a marked strain wins over difficulty, missing difficulty is flagged as a guess", () => {
  assert.deepEqual(songStrain(make("a", 5), { a: 1 }), { strain: 1, guessed: false });
  assert.deepEqual(songStrain(make("a"), {}), { strain: 2, guessed: true });
  assert.deepEqual([1, 2, 3, 4, 5].map(d => songStrain(make("a", d), {}).strain), [1, 1, 2, 3, 3]);
  assert.equal(songStrain(make("constructor"), {}).guessed, true);
});

test("the same artist is not placed twice in a row when another is available", () => {
  const songs = [...Array.from({ length: 4 }, (_, i) => make(`x${i}`, 1, "X")), ...Array.from({ length: 8 }, (_, i) => make(`y${i}`, 1))];
  const { items } = planSetlist(pool(songs), { condition: "normal", minutes: 30, minutesPerSong: 5, random: seeded(5) });
  const pairs = items.slice(1).filter((x, i) => x.song.artist === items[i].song.artist);
  assert.ok(pairs.length <= 1);
});

test("swap keeps position, never raises strain, and reports when nothing is left", () => {
  const candidates = pool(book(4, 0, 2));
  const plan = planSetlist(candidates, { condition: "tired", minutes: 10, minutesPerSong: 5, random: seeded(1) });
  const next = swapSong(plan.items, 0, candidates, new Set(), seeded(1))!;
  assert.notEqual(next[0].song.id, plan.items[0].song.id);
  assert.equal(next[1].song.id, plan.items[1].song.id);
  assert.equal(next[0].strain, 1);
  assert.equal(swapSong(plan.items, 0, candidates, new Set(["e0", "e1", "e2", "e3"])), null);
});

test("an empty book gives an empty plan", () => {
  assert.deepEqual(planSetlist([], { condition: "good", minutes: 60, minutesPerSong: 5 }).items, []);
});
