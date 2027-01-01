import test from "node:test";
import assert from "node:assert/strict";
import { MusicBrainzAliasProvider } from "../src/lyrics/providers/musicbrainz.ts";
import { annotatedLatinTitle } from "../src/lyrics/versions.ts";
import { getSongAliases } from "../src/utils/songAliases.ts";
import { describeStatus } from "../src/hooks/useAutoLyrics.ts";
import { resolveLyricsDetailed } from "../src/lyrics/pipeline.ts";
import { LrclibProvider } from "../src/lyrics/providers/lrclib.ts";
import { RequestLimiter } from "../src/lyrics/requestLimiter.ts";
import { LyricsApiError } from "../src/lyrics/errors.ts";
import { isExpired } from "../src/lyrics/cache.ts";
import { buildSearchPlan } from "../src/lyrics/searchPlan.ts";
import { LYRICS_SEARCH_REVISION, type SyncEntry } from "../src/lyrics/types.ts";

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
  assert.ok(entry.candidate && typeof entry.candidate.duration === "number" && entry.candidate.duration < 210);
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
  assert.ok(!isExpired({ ...entry, searchRevision: LYRICS_SEARCH_REVISION } as SyncEntry));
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

// 여덟 줄짜리 가사. 줄마다 간격이 달라 시각이 우연히 겹치지 않는다.
const gaps = [8, 13, 21, 25, 34, 40, 51, 58];
const longLrc = (lines: string[], shift = 0) => lines.map((line, i) => `[00:${String(gaps[i] + shift).padStart(2, "0")}.00]${line}`).join("\n");
const longKorean = Array.from({ length: 8 }, (_, i) => `가상의 ${"가나다라마바사아"[i]} 번째 소절입니다`);
const longRoman = Array.from({ length: 8 }, (_, i) => `gasangui ${"abcdefgh"[i]} beonjjae sojeol`);
const long = (lines: string[], duration: number, shift = 0, title = "가상곡", artistName = "가상가수") =>
  ({ id: nextId++, trackName: title, artistName, duration, plainLyrics: lines.join("\n"), syncedLyrics: longLrc(lines, shift) });

test("copies with the same line times are chosen even when their lengths differ", async () => {
  const { entry } = await serve([long(longKorean, 292), long(longKorean, 279)]).run();
  assert.equal(entry.outcome, "synced");
  const preview = long(longKorean, 30), full = long(longKorean, 244);
  assert.equal((await serve([preview, full]).run()).entry.candidate?.id, String(full.id), "a preview clip's length is not trusted");
  assert.equal((await serve([long(longKorean, 292), long(longKorean, 279, 1.5 * 2)]).run()).entry.outcome, "needs-choice");
});
test("the same recording written down differently is one recording, another song is not", async () => {
  const variant = longKorean.map((line, i) => i % 2 ? line : `다르게 받아 적은 ${"가나다라마바사아"[i]} 소절`);
  assert.equal((await serve([long(longKorean, 184), long(variant, 184), long(longRoman, 184)]).run()).entry.outcome, "synced");
  const others = longKorean.map((_, i) => `겹치지 않는 노래 ${"가나다라마바사아"[i]} 줄`);
  assert.equal((await serve([long(longKorean, 184), long(others, 184)]).run()).entry.outcome, "needs-choice");
});
test("one original supported by a romanized copy of the same length is chosen", async () => {
  const original = long(longKorean, 237);
  const { entry } = await serve([long(longRoman, 237), original]).run();
  assert.equal(entry.candidate?.id, String(original.id));
  assert.equal((await serve([long(longRoman, 200), long(longKorean, 237)]).run()).entry.outcome, "needs-choice");
});
test("titles that differ only by brackets support each other", async () => {
  const title = "7월 7일", input = { ...song, title: "7월7일" };
  const records = [long(longKorean, 262, 0, `${title} (Virtual Night Song)`), long(longKorean, 254, 1, `${title} (Virtual Night Song)`),
    ...[262, 262, 270].map((d, i) => long(longKorean, d, i, `${title} Virtual Night Song`))];
  const { entry } = await serve(records).run(input);
  assert.equal(entry.outcome, "synced");
  assert.equal(entry.candidate?.duration, 262);
});
test("an unclear first page is followed by a few more searches", async () => {
  const unclear = [record(korean, 180), record(korean, 200, 20)];
  const later = serve([unclear, [...unclear, record(korean, 200, 20)]]);
  assert.equal((await later.run({ ...song, artistAliases: ["Virtual Singer"] } as typeof song)).entry.outcome, "synced");
  const never = serve([unclear]);
  assert.equal((await never.run()).entry.outcome, "needs-choice");
  assert.ok(never.urls.length <= 5, `${never.urls.length} requests`);
});
test("songs by other artists are not presented as recordings of this song", async () => {
  const cover = long(longKorean, 226, 0, "가상곡", "Unrelated Person ZZZ");
  const { entry } = await serve([cover]).run();
  assert.equal(entry.outcome, "needs-choice");
  assert.equal(entry.otherArtistOnly, true);
  assert.match(describeStatus({ searching: false, error: null, entry, ownSynced: false, enabled: true }).text, /이 가수의 가사는 찾지 못했어요/);
  const own = [long(longKorean, 200), long(longKorean, 230, 3)];
  const mixed = (await serve([cover, ...own]).run()).entry;
  assert.deepEqual(mixed.options?.map((o) => o.id).sort(), own.map((r) => String(r.id)).sort());
  assert.equal(mixed.otherArtistOnly, undefined);
});
test("songs registered only under English names are found through known spellings", async () => {
  for (const [title, artist, foundTitle, foundArtist] of [["토요일 밤에", "손담비", "Saturday Night", "Son Dam Bi"], ["오리날다", "체리필터", "flying duck", "CHERRY FILTER"],
    ["하이라이트 (Highlight)", "터치드", "Highlight", "TOUCHED"]]) {
    const aliases = getSongAliases({ title, artist });
    const rows = [long(longKorean, 200, 0, foundTitle, foundArtist)];
    const provider = new LrclibProvider("https://lrclib.test", (async (raw: string) => {
      const u = new URL(raw);
      const same = (a: string | null, b: string) => a?.toLowerCase() === b.toLowerCase();
      return Response.json(same(u.searchParams.get("track_name"), foundTitle) && same(u.searchParams.get("artist_name"), foundArtist) && u.pathname.endsWith("search") ? rows : []);
    }) as typeof fetch);
    const { entry } = await resolveLyricsDetailed({ songId: "s", title, artist, ownLyrics: "", titleAliases: aliases.titles, artistAliases: aliases.artists }, provider);
    assert.equal(entry.outcome, "synced", title);
  }
});
test("an English title written next to a Korean title is used, but not credits or versions", () => {
  assert.equal(annotatedLatinTitle("하이라이트 (Highlight)"), "Highlight");
  for (const title of ["곡 (feat. Someone)", "곡 (Live)", "곡 (Drama OST)", "곡 (Acoustic ver.)", "곡 (버전)", "Song (Other)", "곡"]) assert.equal(annotatedLatinTitle(title), undefined, title);
});
test("a busy name service is retried and confirmed names are remembered", async () => {
  let calls = 0, text: string | null = null;
  const store = { read: () => text, write: (next: string) => { text = next; } };
  const reply = (async (raw: string) => {
    calls++;
    if (calls <= 2) return new Response("busy", { status: 503 });
    return Response.json(raw.includes("/artist") ? { artists: [{ id: "a", name: "Virtual Singer", score: 100, aliases: [{ name: "가상가수" }] }] }
      : { recordings: [{ id: "r", title: "Virtual Song", aliases: [{ name: "가상곡" }], "artist-credit": [{ artist: { id: "a" } }] }] });
  }) as typeof fetch;
  const options = { retryDelayMs: 0, store };
  const expected = { artists: ["Virtual Singer", "가상가수"], titles: ["Virtual Song", "가상곡"] };
  assert.deepEqual(await new MusicBrainzAliasProvider("https://mb.test", reply, 0, options).lookup("가상곡", "가상가수"), expected);
  assert.equal(calls, 4);
  assert.deepEqual(await new MusicBrainzAliasProvider("https://mb.test", reply, 0, options).lookup("가상곡", "가상가수"), expected);
  assert.equal(calls, 4, "no request on the next visit");
  text = "broken";
  calls = 0;
  const always = (async () => { calls++; return new Response("busy", { status: 503 }); }) as unknown as typeof fetch;
  assert.equal((await new MusicBrainzAliasProvider("https://mb.test", always, 0, options).lookup("가상곡", "가상가수")).lookupUnavailable, true);
  assert.equal(calls, 3);
  assert.equal(text, "broken", "failures are not stored");
});
