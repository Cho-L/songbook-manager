import test, { beforeEach } from "node:test";
import assert from "node:assert/strict";
import { handleLyricsTranslate, parseNumbered, TRANSLATE_MODEL } from "../src/server/lyricsTranslateHandler.ts";
import { linesForAi, resetAiPause, translateLyrics } from "../src/services/lyricsTranslation.ts";
import type { TranslatorFactory } from "../src/lyrics/translate.ts";

const bookId = "10000000-0000-4000-8000-00000000000a";
const lines = ["夜の歌", "a night song"];
// Cloudflare Workers의 fetch는 redirect: "error"를 받으면 요청하지 않고 TypeError를 던진다.
const auth = (async (_: unknown, init?: RequestInit) => {
  if (init?.redirect === "error") throw new TypeError("Invalid redirect value");
  return Response.json({ id: bookId });
}) as typeof fetch;
const base = { SUPABASE_URL: "https://auth.invalid", SUPABASE_SERVICE_ROLE_KEY: "mock" };
const ai = (answer: unknown) => { const calls: [string, Record<string, unknown>][] = [];
  return { calls, AI: { run: async (model: string, input: unknown) => { calls.push([model, input as Record<string, unknown>]); if (answer instanceof Error) throw answer; return answer; } } }; };
function request(body: unknown = { bookId, lines }, headers: Record<string, string> = {}) {
  const text = JSON.stringify(body);
  return new Request("https://test.invalid/api/lyrics-translate", { method: "POST", body: text,
    headers: { origin: "https://test.invalid", authorization: "Bearer test", "content-length": String(Buffer.byteLength(text)), ...headers } });
}
beforeEach(resetAiPause);

test("the whole song is sent at once with thinking off", async () => {
  const model = ai({ choices: [{ message: { content: "1. 밤의 노래\n2. 어느 밤의 노래" } }] });
  const response = await handleLyricsTranslate(request(), { ...base, AI: model.AI }, auth);
  assert.deepEqual(await response.json(), { translations: ["밤의 노래", "어느 밤의 노래"] });
  assert.equal(response.headers.get("cache-control"), "no-store");
  assert.equal(model.calls.length, 1);
  const [name, input] = model.calls[0];
  assert.equal(name, TRANSLATE_MODEL);
  assert.deepEqual(input.chat_template_kwargs, { enable_thinking: false });
  assert.equal((input.messages as { content: string }[])[1].content, "1. 夜の歌\n2. a night song");
});
test("only the signed-in owner on this site can use it", async () => {
  const model = ai({ response: "1. 밤" }), env = { ...base, AI: model.AI };
  const status = async (r: Request, e: object = env, send = auth) => (await handleLyricsTranslate(r, e, send)).status;
  assert.equal(await status(request(undefined, { origin: "https://other.invalid" })), 403);
  assert.equal(await status(request(undefined, { authorization: "" })), 401);
  assert.equal(await status(request(), env, (async () => Response.json({ id: "other" })) as unknown as typeof fetch), 403);
  assert.equal(await status(request(), env, (async () => new Response(null, { status: 401 })) as unknown as typeof fetch), 403);
  assert.equal(await status(request(), base), 503);
  assert.equal(await status(request(undefined, { "content-length": "50000" })), 413);
  assert.equal(await status(request(), { ...env, TRANSLATE_LIMIT: { limit: async () => ({ success: false }) } }), 429);
  assert.equal(model.calls.length, 0);
});
test("a redirected sign-in check is refused", async () => {
  const model = ai({ response: "1. 밤" });
  const moved = (async () => new Response(null, { status: 302, headers: { location: "https://other.invalid" } })) as unknown as typeof fetch;
  assert.equal((await handleLyricsTranslate(request(), { ...base, AI: model.AI }, moved)).status, 403);
  assert.equal(model.calls.length, 0);
});
test("bad input never reaches the model", async () => {
  const model = ai({ response: "1. 밤" });
  for (const body of [null, {}, { bookId, lines: [] }, { bookId, lines: [1] }, { bookId, lines: ["a".repeat(301)] }, { bookId, lines: Array(121).fill("a b") },
    { bookId, lines: Array.from({ length: 30 }, (_, i) => `${i}`.padEnd(250, "a")) }, { bookId: "x", lines }]) {
    assert.equal((await handleLyricsTranslate(request(body), { ...base, AI: model.AI }, auth)).status, 400);
  }
  assert.equal(model.calls.length, 0);
});
test("a used-up daily allowance is told apart from other failures and lyrics are not logged", async (t) => {
  const log = t.mock.method(console, "error", () => {});
  const daily = await handleLyricsTranslate(request(), { ...base, AI: ai(new Error("4006: you have used up your daily free allocation of 10,000 neurons")).AI }, auth);
  assert.deepEqual([daily.status, await daily.json()], [429, { reason: "daily" }]);
  assert.equal((await handleLyricsTranslate(request(), { ...base, AI: ai(new Error("broken 夜の歌")).AI }, auth)).status, 502);
  assert.equal((await handleLyricsTranslate(request(), { ...base, AI: ai({ response: "" }).AI }, auth)).status, 502);
  assert.equal(log.mock.callCount(), 1);
  assert.ok(!JSON.stringify(log.mock.calls[0].arguments).includes("夜"));
});
test("only numbered Korean lines are accepted", () => {
  assert.deepEqual(parseNumbered("번역입니다\n1. 밤의 노래\n2) 둘째\n3. 夜の歌\n4. hello\n5. 夜の 노래\n9. 없는 줄\n1. 다시", 6), ["밤의 노래", "둘째", "", "", "", ""]);
});

const post = (response: () => Response) => { const sent: { lines: string[] }[] = [];
  return { sent, send: (async (_: string, init: RequestInit) => { sent.push(JSON.parse(String(init.body))); return response(); }) as unknown as typeof fetch }; };
const run = async (all: string[], wanted: string[], opts: Parameters<typeof translateLyrics>[3]) => {
  const found = new Map<string, string>();
  const count = await translateLyrics(all, wanted, (text, value) => found.set(text, value), { bookId, token: async () => "t", ...opts });
  return { count, found };
};
const browser: TranslatorFactory = { create: async () => ({ translate: async () => "브라우저 번역" }) };

test("lines with a meaning give context but are not changed", async () => {
  const p = post(() => Response.json({ translations: ["하나", "둘"] }));
  const { count, found } = await run(["夜の歌", "한글 줄", "a night song", "夜の歌"], ["a night song"], { send: p.send });
  assert.deepEqual(p.sent[0].lines, ["夜の歌", "a night song"]);
  assert.equal(count, 1);
  assert.deepEqual([...found], [["a night song", "둘"]]);
});
test("a failure explains itself, and only the next click uses the browser translator", async () => {
  const p = post(() => Response.json({ reason: "daily" }, { status: 429 }));
  let now = 0;
  const opts = { send: p.send, factory: browser, now: () => now };
  await assert.rejects(run(lines, lines, opts), /오전 9시.*한 번 더 누르면/);
  assert.equal((await run(lines, lines, opts)).found.get("夜の歌"), "브라우저 번역");
  assert.equal(p.sent.length, 1);
  now = 61 * 60 * 1000;
  await assert.rejects(run(lines, lines, opts));
  assert.equal(p.sent.length, 2);
});
test("a short burst limit does not switch translators, and without one the AI is tried again", async () => {
  const busy = post(() => Response.json({ reason: "busy" }, { status: 429 }));
  await assert.rejects(run(lines, lines, { send: busy.send, factory: browser }), /1분 뒤/);
  await assert.rejects(run(lines, lines, { send: busy.send, factory: browser }), /1분 뒤/);
  assert.equal(busy.sent.length, 2);
  const broken = post(() => new Response("<html>", { status: 200 }));
  await assert.rejects(run(lines, lines, { send: broken.send }), (e: Error) => /하지 못했어요/.test(e.message) && !/한 번 더/.test(e.message));
  await assert.rejects(run(lines, lines, { send: broken.send }));
  assert.equal(broken.sent.length, 2);
});
test("visitors use only the browser translator, and long songs stay within the limit", async () => {
  const p = post(() => Response.json({}));
  await run(lines, lines, { bookId: undefined, send: p.send, factory: browser });
  assert.equal(p.sent.length, 0);
  assert.equal(linesForAi(Array.from({ length: 200 }, (_, i) => `line ${i}`)).length, 120);
  assert.ok(linesForAi(Array.from({ length: 60 }, (_, i) => `${i} `.padEnd(290, "a"))).join("").length <= 6000);
});

test("long lyrics resume from untranslated lines after either request limit", async () => {
  for (const [size, width] of [[121, 12], [31, 200]] as const) {
    const all = Array.from({ length: size }, (_, i) => `example ${i}`.padEnd(width, "a"));
    const first = post(() => Response.json({ translations: Array(size - 1).fill("뜻") }));
    const { found } = await run(all, all, { send: first.send });
    assert.equal(found.size, size - 1);
    assert.equal(first.sent.length, 1);
    const rest = all.filter(line => !found.has(line));
    const next = post(() => Response.json({ translations: ["마지막"] }));
    const result = await run(all, rest, { send: next.send });
    assert.deepEqual(next.sent.map(request => request.lines), [rest]);
    assert.equal(result.found.get(all[size - 1]), "마지막");
  }
});

test("a remaining oversized line does not resend translated context", async () => {
  const p = post(() => Response.json({ translations: ["뜻"] }));
  const long = "example ".repeat(42).trim();
  await assert.rejects(run(["example", long], [long], { send: p.send }), /300자/);
  assert.equal(p.sent.length, 0);
});
