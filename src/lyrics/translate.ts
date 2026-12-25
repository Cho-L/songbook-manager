import { detectLineLang } from "./pronunciation";

/**
 * 브라우저에 들어 있는 번역기(Translator API)로 가사 줄의 뜻을 한국어로 옮긴다.
 * 번역 모델은 사용자의 PC에서 돌아간다. 한 줄씩 직역해서 말투가 딱딱하므로 AI 번역(services/lyricsTranslation.ts)을 쓸 수 없을 때만 쓴다.
 * https://developer.chrome.com/docs/ai/translator-api
 */
interface BrowserTranslator { translate(text: string, options?: { signal?: AbortSignal }): Promise<string>; destroy?(): void }
interface ProgressMonitor { addEventListener(type: "downloadprogress", listener: (event: { loaded: number }) => void): void }
export interface TranslatorFactory {
  create(options: { sourceLanguage: string; targetLanguage: string; signal?: AbortSignal; monitor?: (monitor: ProgressMonitor) => void }): Promise<BrowserTranslator>;
}
type SourceLang = "ja" | "en";
export type TranslateProgress = { stage: "download"; percent: number } | { stage: "translate"; done: number; total: number };

/** API가 있다고 나오지만 응답하지 않는 브라우저가 있다 (2026-12-26, 데스크톱 앱의 내장 브라우저에서 확인). */
export const SILENCE_LIMIT_MS = 45_000;
const MAX_LINE_LENGTH = 500;

export const translatorOf = (scope: unknown = globalThis): TranslatorFactory | undefined => (scope as { Translator?: TranslatorFactory }).Translator;

/** 뜻을 채울 수 있는 줄의 언어. 한글이 섞인 줄은 이미 읽을 수 있으므로 번역하지 않는다. */
export function translatableLang(text: string): SourceLang | null {
  if (/\p{Script=Hangul}/u.test(text) || text.length > MAX_LINE_LENGTH) return null;
  const lang = detectLineLang(text);
  return lang === "ja" || lang === "en" ? lang : null;
}

export class TranslationError extends Error {}
const UNAVAILABLE = "이 브라우저에서는 번역기를 쓸 수 없어요. PC용 크롬이나 엣지를 최신 버전으로 업데이트한 뒤 다시 해 주세요.";

/** 알림(touch) 없이 limit만큼 지나거나 취소되면 기다리지 않는다. */
async function withSilenceLimit<T>(work: (touch: () => void) => Promise<T>, limit: number, signal?: AbortSignal): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  let stop = () => {};
  const guard = new Promise<never>((_, reject) => {
    stop = () => reject(new TranslationError("번역기가 응답하지 않아 멈췄어요. PC용 크롬이나 엣지에서 다시 해 주세요."));
    signal?.addEventListener("abort", () => reject(new DOMException("Aborted", "AbortError")), { once: true });
  });
  const touch = () => { clearTimeout(timer); timer = setTimeout(stop, limit); };
  touch();
  try {
    return await Promise.race([work(touch), guard]);
  } finally {
    clearTimeout(timer);
  }
}

/**
 * 원문 → 한국어 뜻. 같은 줄은 한 번만 번역한다. 중간에 실패하면 그때까지 번역한 줄은 onLine으로 이미 전달돼 있다.
 * 모델을 내려받으려면 사용자의 클릭이 필요하므로, 클릭 처리 안에서 기다림 없이 바로 불러야 한다.
 */
export async function translateLines(texts: string[], onLine: (text: string, translation: string) => void,
  opts: { factory?: TranslatorFactory; signal?: AbortSignal; onProgress?: (progress: TranslateProgress) => void; silenceMs?: number } = {}): Promise<number> {
  const factory = opts.factory ?? translatorOf();
  if (!factory) throw new TranslationError(UNAVAILABLE);
  const unique = [...new Set(texts.map((text) => text.trim()))].flatMap((text) => {
    const lang = translatableLang(text);
    return lang ? [{ text, lang }] : [];
  });
  const langs = [...new Set(unique.map(({ lang }) => lang))];
  const limit = opts.silenceMs ?? SILENCE_LIMIT_MS;
  const loaded = new Map<SourceLang, number>();
  const pending = langs.map((sourceLanguage) => withSilenceLimit((touch) => factory.create({ sourceLanguage, targetLanguage: "ko", signal: opts.signal,
    monitor: (monitor) => monitor.addEventListener("downloadprogress", (event) => {
      touch();
      loaded.set(sourceLanguage, event.loaded);
      opts.onProgress?.({ stage: "download", percent: Math.round(langs.reduce((sum, lang) => sum + (loaded.get(lang) ?? 0), 0) / langs.length * 100) });
    }) }), limit, opts.signal));
  const created = await Promise.allSettled(pending);
  const translators = new Map(created.flatMap((result, i) => result.status === "fulfilled" ? [[langs[i], result.value] as const] : []));
  let done = 0, translated = 0;
  try {
    opts.signal?.throwIfAborted();
    const failed = created.find((result) => result.status === "rejected");
    if (failed && !translators.size) throw failed.reason instanceof TranslationError ? failed.reason : new TranslationError(UNAVAILABLE);
    for (const { text, lang } of unique) {
      opts.signal?.throwIfAborted();
      const translator = translators.get(lang);
      if (translator) {
        const result = (await withSilenceLimit(() => translator.translate(text, { signal: opts.signal }), limit, opts.signal)).replace(/\s+/gu, " ").trim();
        // 원문을 그대로 돌려준 줄("La la la")은 뜻이 아니다.
        if (result && result.toLowerCase() !== text.toLowerCase()) { onLine(text, result); translated++; }
      }
      opts.onProgress?.({ stage: "translate", done: ++done, total: unique.length });
    }
  } finally {
    translators.forEach((translator) => translator.destroy?.());
  }
  return translated;
}

const PREFIX = "songbook:lyrics-translation:v2:";
/** v1(한 줄씩 직역한 결과)은 읽지 않는다. 다시 누르면 문맥을 본 번역으로 채운다.
 * 이 브라우저에만 두는 자동 번역. 원문 줄을 열쇠로 써서 가사가 바뀌어도 다른 줄에 붙지 않는다. */
export function readTranslations(songId: string): Record<string, string> {
  try {
    const saved: unknown = JSON.parse(localStorage.getItem(PREFIX + songId) ?? "{}");
    return saved && typeof saved === "object" ? Object.fromEntries(Object.entries(saved).filter(([, value]) => typeof value === "string")) : {};
  } catch {
    return {};
  }
}
export function writeTranslations(songId: string, translations: Record<string, string>): void {
  try {
    if (Object.keys(translations).length) localStorage.setItem(PREFIX + songId, JSON.stringify(translations));
    else localStorage.removeItem(PREFIX + songId);
  } catch {
    // 저장하지 못해도 이번 화면에서는 그대로 쓴다
  }
}
