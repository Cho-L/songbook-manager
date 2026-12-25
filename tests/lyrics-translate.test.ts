import test from "node:test";
import assert from "node:assert/strict";
import { readTranslations, translatableLang, translateLines, TranslationError, writeTranslations, type TranslateProgress, type TranslatorFactory } from "../src/lyrics/translate.ts";

function fake(translate: (text: string) => Promise<string> | string = (text) => `뜻(${text})`) {
  const created: string[] = [], asked: string[] = [];
  let destroyed = 0;
  const factory: TranslatorFactory = { create: async ({ sourceLanguage, targetLanguage, monitor }) => {
    created.push(`${sourceLanguage}-${targetLanguage}`);
    monitor?.({ addEventListener: (_, listener) => { listener({ loaded: 0.5 }); listener({ loaded: 1 }); } });
    return { translate: async (text) => { asked.push(text); return translate(text); }, destroy: () => { destroyed++; } };
  } };
  return { factory, created, asked, destroyed: () => destroyed };
}
const run = async (texts: string[], f: { factory: TranslatorFactory }, opts = {}) => {
  const found = new Map<string, string>();
  const count = await translateLines(texts, (text, translation) => found.set(text, translation), { factory: f.factory, ...opts });
  return { count, found };
};

test("only Japanese and English lines are translated", () => {
  assert.equal(translatableLang("夜の歌"), "ja");
  assert.equal(translatableLang("a night song"), "en");
  for (const text of ["밤의 노래", "Oh 밤의 노래", "", "[Chorus]", "...", "a".repeat(501)]) assert.equal(translatableLang(text), null, text);
});
test("repeated lines are translated once with a translator per language", async () => {
  const f = fake(), progress: TranslateProgress[] = [];
  const { count, found } = await run(["夜の歌", " 夜の歌 ", "a night song", "밤의 노래"], f, { onProgress: (p: TranslateProgress) => progress.push(p) });
  assert.equal(count, 2);
  assert.deepEqual(f.created, ["ja-ko", "en-ko"]);
  assert.deepEqual(f.asked, ["夜の歌", "a night song"]);
  assert.equal(found.get("夜の歌"), "뜻(夜の歌)");
  assert.deepEqual(progress.filter((p) => p.stage === "download").map((p) => p.stage === "download" && p.percent), [25, 50, 75, 100]);
  assert.deepEqual(progress.at(-1), { stage: "translate", done: 2, total: 2 });
  assert.equal(f.destroyed(), 2);
});
test("translators are requested before anything is awaited, so the click still counts", () => {
  const f = fake();
  void translateLines(["夜の歌", "a night song"], () => {}, { factory: f.factory });
  assert.deepEqual(f.created, ["ja-ko", "en-ko"]);
});
test("an echoed line has no meaning and line breaks are removed", async () => {
  const { count, found } = await run(["La la la", "a night song"], fake((text) => text.startsWith("La") ? "la la la" : "밤의\n노래"));
  assert.equal(count, 1);
  assert.deepEqual([...found], [["a night song", "밤의 노래"]]);
});
test("missing, refusing and silent translators end with a message", async () => {
  await assert.rejects(translateLines(["夜の歌"], () => {}), TranslationError);
  const refuse: TranslatorFactory = { create: async () => { throw new DOMException("no", "NotSupportedError"); } };
  await assert.rejects(run(["夜の歌"], { factory: refuse }), TranslationError);
  const silent: TranslatorFactory = { create: () => new Promise(() => {}) };
  await assert.rejects(run(["夜の歌"], { factory: silent }, { silenceMs: 10 }), /응답하지 않아/);
  await assert.rejects(run(["夜の歌"], fake(() => new Promise<string>(() => {})), { silenceMs: 10 }), /응답하지 않아/);
});
test("one unavailable language does not block the other", async () => {
  const f = fake();
  const factory: TranslatorFactory = { create: (o) => o.sourceLanguage === "en" ? Promise.reject(new Error("no")) : f.factory.create(o) };
  assert.deepEqual([...(await run(["夜の歌", "a night song"], { factory })).found.keys()], ["夜の歌"]);
});
test("lines finished before a failure or a stop are kept", async () => {
  const found: string[] = [], controller = new AbortController();
  let n = 0;
  const stopping = fake(() => { if (++n === 2) controller.abort(); return "뜻"; });
  await assert.rejects(translateLines(["a one", "a two", "a three"], (text) => found.push(text), { factory: stopping.factory, signal: controller.signal }), { name: "AbortError" });
  assert.equal(found[0], "a one");
  assert.ok(!found.includes("a three"));
  assert.equal(stopping.destroyed(), 1);
});
test("saved translations survive broken storage", () => {
  const store = new Map<string, string>();
  Object.defineProperty(globalThis, "localStorage", { configurable: true, value: { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v), removeItem: (k: string) => void store.delete(k) } });
  writeTranslations("s", { "夜の歌": "밤의 노래" });
  assert.deepEqual(readTranslations("s"), { "夜の歌": "밤의 노래" });
  assert.deepEqual(readTranslations("other"), {});
  writeTranslations("s", {});
  assert.equal(store.size, 0);
  store.set("songbook:lyrics-translation:v1:s", "{broken");
  assert.deepEqual(readTranslations("s"), {});
});
