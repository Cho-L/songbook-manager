import test from "node:test";
import assert from "node:assert/strict";
import { resolveLyricsDetailed } from "../src/lyrics/pipeline.ts";
import { LrclibProvider } from "../src/lyrics/providers/lrclib.ts";
import { RequestLimiter } from "../src/lyrics/requestLimiter.ts";
import { LyricsApiError } from "../src/lyrics/errors.ts";
import { isExpired } from "../src/lyrics/cache.ts";
import { buildSearchPlan } from "../src/lyrics/searchPlan.ts";
import type { SyncEntry } from "../src/lyrics/types.ts";

// 가사는 모두 테스트용으로 지어낸 문장이다.
const korean = ["가상의 첫 소절입니다", "두 번째 줄을 적어요", "세 번째 줄도 있어요", "마지막 줄로 끝나요"];
const roman = ["gasangui cheot sojeol", "du beonjjae jureul", "se beonjjae juldo", "majimak julro"];
const other = ["전혀 다른 노래예요", "여기에는 다른 말만", "겹치는 줄이 없어요", "그래서 구분됩니다"];
const lrc = (lines: string[], start: number) => lines.map((line, i) => `[00:${String(start + i * 5).padStart(2, "0")}.00]${line}`).join("\n");
let nextId = 1;
const record = (lines: string[], duration: number, start: number | null = 10, title = "가상곡") =>
  ({ id: nextId++, trackName: title, artistName: "가상가수", duration, plainLyrics: lines.join("\n"), syncedLyrics: start === null ? null : lrc(lines, start) });
const song = { songId: "s", title: "가상곡", artist: "가상가수", ownLyrics: "" };
function serve(pages: unknown[][] | unknown[]) {
  const urls: string[] = [];
  const list = Array.isArray(pages[0]) ? pages as unknown[][] : [pages as unknown[]];
  const provider = new LrclibProvider("https://lrclib.test", (async (url: string) => {
    urls.push(url);
    return Response.json(url.includes("/api/get") ? {} : list[Math.min(urls.length, list.length) - 1], { status: url.includes("/api/get") ? 404 : 200 });
  }) as typeof fetch);
  return { urls, run: (input = song) => resolveLyricsDetailed(input, provider) };
}

test("many copies of one recording are chosen automatically", async () => {
  const usual = [record(korean, 211, 11), record(korean, 211, 11), record(korean, 212, 12), record(korean, 211, 30)];
  const { entry } = await serve([record(korean, 164, 3), ...usual, record(roman, 211, 11), record(korean, 220, 20)]).run();
  assert.equal(entry.outcome, "synced");
  assert.ok(usual.slice(0, 3).some((r) => String(r.id) === entry.candidate?.id), "uses the common length and a typical first line time");
  assert.equal(entry.lines[0].text, korean[0]);
  assert.ok(entry.warnings.some((w) => w.includes("여러 번 등록")));
});
test("romanized copies do not win even when there are more of them", async () => {
  const { entry } = await serve([...Array.from({ length: 5 }, () => record(roman, 200)), record(korean, 200), record(korean, 200)]).run();
  assert.equal(entry.outcome, "synced");
  assert.equal(entry.lines[0].text, korean[0]);
});
test("unclear cases still ask the person", async () => {
  for (const records of [
    [record(korean, 200), record(korean, 200), record(other, 200), record(other, 200)],
    [record(korean, 180), record(korean, 200), record(korean, 230)],
    [record(korean, 180), record(other, 200)],
  ]) assert.equal((await serve(records).run()).entry.outcome, "needs-choice");
});
test("a Korean title written inside the provider title's brackets is recognised", async () => {
  const { entry } = await serve([record(korean, 200, 10, "Virtual Song (가상곡)"), record(korean, 200, 10, "Virtual Song (가상곡)")]).run();
  assert.equal(entry.outcome, "synced");
  for (const title of ["Virtual Song (가상곡 Live)", "Virtual Song (다른곡)"]) {
    assert.notEqual((await serve([record(korean, 200, 10, title)]).run()).entry.outcome, "synced");
  }
  const cover = { ...record(korean, 200, 10, "Virtual Song (가상곡)"), artistName: "모르는사람" };
  assert.notEqual((await serve([cover]).run()).entry.outcome, "synced");
});
test("a live or remixed copy is never picked for the original", async () => {
  const { entry } = await serve([...Array.from({ length: 6 }, () => record(korean, 240, 25, "가상곡 (Live)")), record(korean, 200), record(korean, 201)]).run();
  assert.equal(entry.candidate?.duration! < 210, true);
});
test("search continues past untimed lyrics, within a limit", async () => {
  const plain = [record(korean, 200, null)];
  const found = serve([plain, plain, [record(korean, 200)]]);
  const result = await found.run({ ...song, titleAliases: ["Virtual Song"], artistAliases: ["Virtual Singer"] } as typeof song);
  assert.equal(result.entry.outcome, "synced");
  const never = serve([plain]);
  assert.equal((await never.run()).entry.outcome, "lyrics-only");
  assert.ok(never.urls.length <= 5, `${never.urls.length} requests`);
});
test("numbers inside Korean titles are also searched with a space", () => {
  assert.ok(buildSearchPlan("7월7일", "레드벨벳", { artists: ["Red Velvet"], titles: [] }).slice(0, 6).some((s) => s.title === "7월 7일" && s.artist === "Red Velvet"));
  assert.ok(!buildSearchPlan("밤편지", "아이유").some((s) => s.label === "number-spacing"));
});
test("older untimed results are searched once more", () => {
  const entry = { outcome: "lyrics-only", createdAt: Date.now(), searchRevision: 6 } as SyncEntry;
  assert.ok(isExpired(entry));
  assert.ok(!isExpired({ ...entry, searchRevision: 7 } as SyncEntry));
});

function clock() {
  let time = 0; const waits: number[] = [];
  return { waits, now: () => time, sleep: async (ms: number) => { waits.push(ms); time += ms; }, get time() { return time; } };
}
test("requests are spaced out after a short burst", async () => {
  const c = clock(); const at: number[] = [];
  const limiter = new RequestLimiter({ burst: 3, intervalMs: 800, now: c.now, sleep: c.sleep });
  for (let i = 0; i < 6; i++) await limiter.run(async () => { at.push(c.now()); });
  assert.deepEqual(at, [0, 0, 0, 800, 1600, 2400]);
});
test("a short rate limit is retried, a long or repeated one is reported", async () => {
  const limit = (seconds?: number) => { const e = new LyricsApiError("rate-limit", "limited", 429); if (seconds) { e.retryAfterRequested = true; e.retryAt = c.now() + seconds * 1000; } return e; };
  let c = clock(), calls = 0;
  let limiter = new RequestLimiter({ now: c.now, sleep: c.sleep });
  assert.equal(await limiter.run(async () => { if (++calls === 1) throw limit(); return "ok"; }), "ok");
  assert.equal(c.time, 2000);
  c = clock(); calls = 0; limiter = new RequestLimiter({ now: c.now, sleep: c.sleep });
  await assert.rejects(limiter.run(async () => { calls++; throw limit(120); }), { status: 429 });
  assert.equal(calls, 1);
  c = clock(); calls = 0; limiter = new RequestLimiter({ now: c.now, sleep: c.sleep });
  await assert.rejects(limiter.run(async () => { calls++; throw limit(); }), { status: 429 });
  assert.equal(calls, 3);
});
