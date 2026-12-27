import { supabase } from "./supabaseClient";
import { translatableLang, translateLines, TranslationError, translatorOf, type TranslateProgress, type TranslatorFactory } from "../lyrics/translate";

const MAX_LINES = 120;
const MAX_CHARS = 6000;
const MAX_LINE = 300;
const RETRY_AFTER_MS = 60 * 60 * 1000;
/** AI 번역이 막혔을 때 다음 클릭부터는 브라우저 번역기를 쓴다. */
let aiPausedUntil = 0;
export const resetAiPause = () => { aiPausedUntil = 0; };
export const canTranslate = (bookId?: string) => Boolean(translatorOf() || (bookId && supabase));

interface Options {
  /** 로그인한 노래책 주인의 id. 없으면 브라우저 번역기만 쓴다. */
  bookId?: string;
  signal?: AbortSignal;
  onProgress?: (progress: TranslateProgress | { stage: "ai" }) => void;
  token?: () => Promise<string | undefined>;
  send?: typeof fetch;
  factory?: TranslatorFactory;
  now?: () => number;
}

async function sessionToken() {
  return (await supabase?.auth.getSession())?.data.session?.access_token;
}

/** 번역할 줄을 원래 순서대로 한 번씩만 담는다. 문맥을 알 수 있도록 이미 뜻이 있는 줄도 함께 보낸다. */
export function linesForAi(texts: string[], wanted: string[] = texts): string[] {
  const lines = [...new Set(texts.map((text) => text.replace(/\s+/gu, " ").trim()))].filter((text) => translatableLang(text) && text.length <= MAX_LINE);
  if (lines.length <= MAX_LINES && lines.join("").length <= MAX_CHARS) return lines;
  // 긴 곡은 클릭 한 번에 한 묶음만 요청한다. 앞에서 채운 줄 때문에 뒷줄이 밀리지 않게 한다.
  const missing = new Set(wanted.map(text => text.replace(/\s+/gu, " ").trim()));
  const batch: string[] = [];
  let chars = 0;
  for (const line of lines) {
    if (!missing.has(line)) continue;
    if (batch.length === MAX_LINES || chars + line.length > MAX_CHARS) break;
    batch.push(line);
    chars += line.length;
  }
  return batch;
}

/**
 * all: 가사 전체 · wanted: 뜻을 채울 줄. 노래책 주인은 문맥을 보는 AI 번역을, 그 밖에는 브라우저 번역기를 쓴다.
 * 말투가 다른 번역이 말없이 섞이지 않도록, AI가 안 되면 멈추고 안내한 뒤 다음 클릭에서 브라우저 번역기로 바꾼다.
 */
export async function translateLyrics(all: string[], wanted: string[], onLine: (text: string, translation: string) => void, opts: Options = {}): Promise<number> {
  const now = opts.now ?? Date.now;
  const factory = opts.factory ?? translatorOf();
  if (!opts.bookId || (factory && now() < aiPausedUntil)) return translateLines(wanted, onLine, { factory, signal: opts.signal, onProgress: opts.onProgress });
  opts.onProgress?.({ stage: "ai" });
  const pause = (message: string) => {
    aiPausedUntil = now() + RETRY_AFTER_MS;
    return new TranslationError(factory ? `${message} 한 번 더 누르면 브라우저 번역기로 채워요. 말투는 조금 딱딱해요.` : message);
  };
  if (!wanted.length) return 0;
  const lines = linesForAi(all, wanted);
  const included = new Set(lines);
  if (!wanted.some(text => included.has(text.replace(/\s+/gu, " ").trim()))) throw new TranslationError("AI 번역은 한 줄에 300자까지 가능해요. 긴 줄을 나눠 주세요.");
  const token = await (opts.token ?? sessionToken)();
  if (!token) throw pause("로그인이 풀려서 번역하지 못했어요. 다시 로그인해 주세요.");
  let response: Response;
  try {
    response = await (opts.send ?? fetch)("/api/lyrics-translate", {
      method: "POST", headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
      body: JSON.stringify({ bookId: opts.bookId, lines }),
      signal: AbortSignal.any([AbortSignal.timeout(90_000), ...(opts.signal ? [opts.signal] : [])]),
    });
  } catch (error) {
    if (opts.signal?.aborted) throw opts.signal.reason ?? error;
    throw pause("AI 번역이 응답하지 않아요.");
  }
  const data = await response.json().catch(() => null) as { translations?: unknown; reason?: unknown } | null;
  opts.signal?.throwIfAborted();
  if (response.status === 429 && data?.reason === "busy") throw new TranslationError("짧은 시간에 많이 번역했어요. 1분 뒤에 다시 눌러 주세요.");
  if (response.status === 429) throw pause("오늘 쓸 수 있는 AI 번역을 다 썼어요. 오전 9시에 다시 채워져요.");
  if (!response.ok || !Array.isArray(data?.translations)) throw pause("AI 번역을 하지 못했어요.");
  const targets = new Set(wanted.map((text) => text.trim()));
  const translations: unknown[] = data.translations;
  const byLine = new Map(lines.map((line, i) => [line, translations[i]]));
  let count = 0;
  for (const text of targets) {
    const translation = byLine.get(text.replace(/\s+/gu, " ").trim());
    if (typeof translation === "string" && translation.trim()) { onLine(text, translation.trim()); count++; }
  }
  return count;
}
