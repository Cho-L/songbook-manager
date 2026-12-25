import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { handleBookPage, previewTarget } from "../src/server/bookPreview.ts";

const id = "10000000-0000-4000-8000-00000000000a";
const page = readFileSync(new URL("../index.html", import.meta.url), "utf8");
const bots = {
  kakao: "facebookexternalhit/1.1; kakaotalk-scrap/1.0; +https://devtalk.kakao.com/t/scrap/33984",
  discord: "Mozilla/5.0 (compatible; Discordbot/2.0; +https://discordapp.com)",
  x: "Twitterbot/1.0", slack: "Slackbot-LinkExpanding 1.0 (+https://api.slack.com/robots)", telegram: "TelegramBot (like TwitterBot)",
  naver: "Mozilla/5.0 (compatible; Yeti/1.1; +https://naver.me/spd)", google: "Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)",
};
const people = {
  chrome: "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Safari/537.36",
  kakaoInApp: "Mozilla/5.0 (Linux; Android 15; SM-S928N) AppleWebKit/537.36 Chrome/140.0.0.0 Mobile Safari/537.36;KAKAOTALK 2510110",
  obs: "Mozilla/5.0 (Windows NT 10.0) AppleWebKit/537.36 (KHTML, like Gecko) OBS/31.0.0 Chrome/127.0.0.0 Safari/537.36",
};
const get = (path: string, agent: string, init: RequestInit = {}) => new Request("https://songbook.test" + path, { ...init, headers: { "User-Agent": agent, ...init.headers } });
function setup(book: { name?: string; title?: string | null; description?: string | null; songs?: number; status?: number } = {}) {
  const calls: URL[] = [];
  const env = { SUPABASE_URL: "https://db.test", SUPABASE_SERVICE_ROLE_KEY: "server-only-key",
    ASSETS: { fetch: async (request: Request) => request.headers.has("If-None-Match") ? new Response(null, { status: 304 }) : new Response(page, { headers: { "Content-Type": "text/html", ETag: "static" } }) } };
  const fetchImpl = (async (input: string) => {
    const url = new URL(input); calls.push(url);
    const table = url.pathname.split("/").pop();
    if (book.status) return new Response("{}", { status: book.status });
    if (table === "profiles") return Response.json(book.name === undefined ? [] : [{ name: book.name }]);
    if (table === "book_designs") return Response.json(book.title === undefined ? [] : [{ title: book.title, description: book.description ?? null }]);
    return Response.json([], { headers: { "Content-Range": `0-0/${book.songs ?? 0}` } });
  }) as typeof fetch;
  return { calls, env, run: (request: Request) => handleBookPage(request, env, fetchImpl) };
}
const meta = (html: string, key: string) => html.match(new RegExp(`<meta (?:name|property)="${key}" content="([^"]*)"`))?.[1];

test("link previews show the songbook name, introduction and song count", async () => {
  const { run } = setup({ name: "하늘", title: "하늘 노래방", description: "화요일에 만나요", songs: 329 });
  for (const agent of Object.values(bots)) {
    const html = await (await run(get(`/books/${id}`, agent))).text();
    assert.match(html, /<title>하늘 노래방<\/title>/);
    assert.equal(meta(html, "og:title"), "하늘 노래방");
    assert.equal(meta(html, "og:description"), "화요일에 만나요 · 329곡 중에서 골라 로그인 없이 신청해 보세요.");
    assert.equal(meta(html, "description"), meta(html, "og:description"));
    assert.equal(meta(html, "og:url"), `https://songbook.test/books/${id}`);
    assert.equal(meta(html, "og:image"), meta(page, "og:image"));
    assert.match(html, /<div id="root"><\/div>/);
  }
});
test("request links and books without a title are named naturally", async () => {
  const { run } = setup({ name: "하늘", songs: 4 });
  const html = await (await run(get(`/books/${id}/request?q=x`, bots.kakao))).text();
  assert.equal(meta(html, "og:title"), "하늘의 노래책 신청곡 보내기");
  assert.equal(meta(html, "og:url"), `https://songbook.test/books/${id}/request`);
});
test("people, OBS and other paths never wait for the database", async () => {
  const { run, calls } = setup({ name: "하늘" });
  for (const agent of Object.values(people)) assert.equal(await (await run(get(`/books/${id}`, agent))).text(), page);
  assert.equal((await run(get(`/books/${id}`, people.chrome, { headers: { "If-None-Match": "static" } }))).status, 304);
  for (const path of ["/books/demo", "/books/", `/books/${id}x`, "/guide"]) assert.equal(previewTarget(get(path, bots.kakao)), null);
  assert.equal(previewTarget(get(`/books/${id}`, bots.kakao, { method: "HEAD" })), null);
  assert.equal(calls.length, 0);
});
test("streamer text cannot add markup", async () => {
  const { run } = setup({ name: "x", title: `"><script>alert(1)</script>$&$1`, description: `' onload="x"\n\u202e<b>` });
  const html = await (await run(get(`/books/${id}`, bots.discord))).text();
  assert.ok(!html.includes("<script>alert"));
  assert.equal(meta(html, "og:title"), "&quot;&gt;&lt;script&gt;alert(1)&lt;/script&gt;$&amp;$1");
  assert.equal((html.match(/<script/g) ?? []).length, (page.match(/<script/g) ?? []).length);
  assert.ok(!html.includes("\u202e"));
});
test("missing books and database failures keep the normal page", async () => {
  const error = console.error; const logs: string[] = []; console.error = (line: string) => { logs.push(line); };
  try {
    for (const book of [{}, { status: 500 }]) assert.equal(await (await setup(book).run(get(`/books/${id}`, bots.kakao))).text(), page);
    const { env } = setup();
    assert.equal(await (await handleBookPage(get(`/books/${id}`, bots.kakao), env, async () => { throw new Error("server-only-key"); })).text(), page);
    assert.equal(await (await handleBookPage(get(`/books/${id}`, bots.kakao), { ASSETS: env.ASSETS }, async () => assert.fail("no lookup"))).text(), page);
  } finally { console.error = error; }
  assert.ok(logs.length && logs.every((line) => !line.includes("server-only-key") && !line.includes(id)));
});
test("only public fields are requested", async () => {
  const { run, calls } = setup({ name: "하늘" });
  await run(get(`/books/${id}`, bots.kakao));
  assert.deepEqual(calls.map((url) => url.searchParams.get("select")).sort(), ["id", "name", "title,description"]);
});
