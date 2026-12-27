import { checkSong } from "../src/utils/playlistPrep.ts";
import test from "node:test";
import assert from "node:assert/strict";
import { confirmedTitleAlias, entryReadiness, prepareSongs, songLyricsQuery, songReadiness } from "../src/lyrics/prepareBook.ts";
import { resolveLyricsDetailed } from "../src/lyrics/pipeline.ts";
import { LrclibProvider } from "../src/lyrics/providers/lrclib.ts";
import { writeEntry } from "../src/lyrics/cache.ts";
import { LocalSongRepository } from "../src/services/songRepository.ts";
import type { Song } from "../src/types/song.ts";
import type { SyncEntry } from "../src/lyrics/types.ts";

const store = new Map<string, string>();
Object.defineProperty(globalThis, "localStorage", { configurable: true, value: {
  getItem: (key: string) => store.get(key) ?? null, setItem: (key: string, value: string) => void store.set(key, value), removeItem: (key: string) => void store.delete(key),
} });
const song = (id: string, extra: Partial<Song> = {}): Song => ({ id, ownerId: "o", title: "가상곡", artist: "가상가수", tags: [], favorite: false, createdAt: "", updatedAt: "", ...extra }) as Song;
const entry = (outcome: SyncEntry["outcome"], extra: Partial<SyncEntry> = {}) => ({ outcome, lines: [], warps: {}, warnings: [], ...extra }) as unknown as SyncEntry;
const live = () => new AbortController().signal;

test("saved timed lyrics and valid earlier results are not searched again", async () => {
  assert.equal(songReadiness(song("timed", { lyrics: "[00:01.00]가상의 소절\n[00:03.00]다음 소절" })), "ready");
  assert.equal(songReadiness(song("plain", { lyrics: "가상의 소절" })), "todo");
  const target = song("a"), q = songLyricsQuery(target);
  const row = { id: 1, trackName: "가상곡", artistName: "가상가수", duration: 200, plainLyrics: "가상의 소절\n다음 소절", syncedLyrics: "[00:01.00]가상의 소절\n[00:03.00]다음 소절" };
  const provider = new LrclibProvider("https://lrclib.test", (async () => Response.json([row])) as unknown as typeof fetch);
  const { entry: found } = await resolveLyricsDetailed({ songId: "a", title: q.title, artist: q.artist, ownLyrics: q.ownLyrics }, provider);
  assert.equal(songReadiness(target), "todo");
  writeEntry({ ...found, aliasKey: q.aliasKey });
  assert.equal(songReadiness(target), "ready");
  assert.equal(checkSong(target).local, true);
  assert.equal(checkSong(target).synced, true);
  assert.equal(checkSong({ ...target, title: "수정한 곡" }).local, false);
  assert.equal(songReadiness({ ...target, title: "다른 제목" }), "todo");
});
test("a miss caused by a failed request is not reported as missing", () => {
  assert.equal(entryReadiness(entry("not-found")), "missing");
  assert.equal(entryReadiness(entry("not-found", { discovery: { failures: 1 } as SyncEntry["discovery"] })), "todo");
  assert.equal(entryReadiness(entry("lyrics-only")), "untimed");
});
test("songs are searched one at a time and a stop keeps earlier results", async () => {
  const controller = new AbortController(), results: string[] = [];
  let active = 0;
  const stop = await prepareSongs(["1", "2", "3"].map((id) => song(id)), async (s) => {
    assert.equal(++active, 1);
    await Promise.resolve();
    active--;
    if (s.id === "2") controller.abort();
    return { entry: entry("synced"), stored: true };
  }, (s, result) => results.push(s.id + result), controller.signal);
  assert.equal(stop, "stopped");
  assert.deepEqual(results, ["1ready"]);
});
test("a failing service, a rate limit or full storage stops the run", async () => {
  const songs = Array.from({ length: 6 }, (_, i) => song(String(i)));
  let calls = 0;
  assert.equal(await prepareSongs(songs, async () => { calls++; throw new TypeError("offline"); }, () => {}, live()), "service");
  assert.equal(calls, 3);
  calls = 0;
  assert.equal(await prepareSongs(songs, async () => { if (++calls % 2) throw new TypeError("once"); return { entry: entry("synced"), stored: true }; }, () => {}, live()), "finished");
  calls = 0;
  const limited = entry("not-found", { discovery: { stopReason: "rate-limit", failures: 1 } as SyncEntry["discovery"] });
  assert.equal(await prepareSongs(songs, async () => { calls++; return { entry: limited, stored: true }; }, () => {}, live()), "service");
  assert.equal(calls, 1);
  assert.equal(await prepareSongs(songs, async () => ({ entry: entry("synced"), stored: false }), () => {}, live()), "storage");
});
test("only a new title of the same artist's song becomes an alias, and it finds the song elsewhere", async () => {
  const target = song("b");
  const ok = { title: "Virtual, Song", artistSimilarity: 1 };
  assert.equal(confirmedTitleAlias(target, ok), "Virtual Song");
  for (const no of [{ ...ok, artistSimilarity: 0 }, { ...ok, title: "Virtual Song (Live)" }, { ...ok, title: "가상 곡" }]) assert.equal(confirmedTitleAlias(target, no), undefined);
  assert.equal(confirmedTitleAlias({ ...target, titleAliases: ["virtual song"] }, ok), undefined);
  const row = { id: 9, trackName: "Virtual, Song", artistName: "가상가수", duration: 200, plainLyrics: "가상의 소절\n다음 소절", syncedLyrics: "[00:01.00]가상의 소절\n[00:03.00]다음 소절" };
  const find = async (s: Song) => { const q = songLyricsQuery(s);
    return (await resolveLyricsDetailed({ songId: s.id, title: q.title, artist: q.artist, ownLyrics: "", titleAliases: q.known.titles, artistAliases: q.known.artists },
      new LrclibProvider("https://lrclib.test", (async () => Response.json([row])) as unknown as typeof fetch))).entry.outcome; };
  assert.equal(await find(target), "needs-choice");
  assert.equal(await find({ ...target, titleAliases: ["Virtual Song"] }), "synced");
});
test("adding an alias keeps other fields and stops at ten", async () => {
  const repo = new LocalSongRepository();
  const saved = await repo.add({ title: "가상곡", artist: "가상가수", memo: "메모", titleAliases: ["하나"] } as never, "o");
  assert.equal(await repo.addTitleAlias(saved.id, "Virtual Song"), true);
  assert.equal(await repo.addTitleAlias(saved.id, "virtual song"), true);
  const read = async () => (await repo.getByOwner("o")).find((s) => s.id === saved.id)!;
  assert.deepEqual([(await read()).titleAliases, (await read()).memo], [["하나", "Virtual Song"], "메모"]);
  for (let i = 0; i < 8; i++) await repo.addTitleAlias(saved.id, `별칭${i}`);
  assert.equal(await repo.addTitleAlias(saved.id, "열한 번째"), false);
  assert.equal((await read()).titleAliases?.length, 10);
  await assert.rejects(repo.addTitleAlias("none", "x"));
});

test("일부 줄만 시간이 있으면 미리 찾기와 방송 준비 모두 일부 싱크다", () => {
  const partial = song("partial", { lyrics: "[00:01.00]첫 줄\n둘째 줄" });
  assert.equal(songReadiness(partial), "partial");
  assert.equal(checkSong(partial).synced, false);
  assert.equal(checkSong(partial).syncLabel, "일부 싱크");
  assert.equal(entryReadiness(entry("partial")), "partial");
  assert.equal(entryReadiness(entry("synced", { lines: [{ time: null, text: "둘째 줄", matched: false }] })), "partial");
});
