import { useEffect, useMemo, useRef, useState } from "react";
import type { LyricLine } from "../utils/lyrics";
import { isAbort } from "../lyrics/errors";
import { readTranslations, translatableLang, TranslationError, writeTranslations, type TranslateProgress } from "../lyrics/translate";
import { canTranslate, translateLyrics } from "../services/lyricsTranslation";

export function describeProgress(progress: TranslateProgress | { stage: "ai" } | null): string {
  if (!progress) return "번역기를 준비하고 있어요.";
  if (progress.stage === "ai") return "가사를 번역하고 있어요. 조금 걸릴 수 있어요.";
  return progress.stage === "download" ? `번역기를 내려받고 있어요. ${progress.percent}% (처음 한 번만)` : `뜻을 채우고 있어요. ${progress.done}/${progress.total}줄`;
}
export const describeTranslationError = (error: unknown) => error instanceof TranslationError ? error.message : "번역하지 못했어요. 잠시 뒤 다시 해 주세요.";

function mergeSaved(source: LyricLine[], preview: Record<string, string>) {
  return source.some((line) => !line.trans && preview[line.text.trim()])
    ? source.map((line) => line.trans || !preview[line.text.trim()] ? line : { ...line, trans: preview[line.text.trim()] }) : source;
}

const EMPTY: Record<string, string> = {};

/** 노래·공연 화면에서 자동 번역한 뜻을 가사 줄에 붙인다. 곡에 저장된 뜻이 항상 먼저다. bookId: 로그인한 노래책 주인 */
export function useLyricTranslation(songId: string | undefined, source: LyricLine[], bookId?: string) {
  const [state, setState] = useState<{ songId?: string; saved: Record<string, string>; draft?: Record<string, string>; running?: boolean; message: string }>(() =>
    ({ songId, saved: songId ? readTranslations(songId) : EMPTY, message: "" }));
  // 곡이 바뀌면 그 곡의 번역으로 바꾼다.
  if (state.songId !== songId) setState({ songId, saved: songId ? readTranslations(songId) : EMPTY, message: "" });
  const saved = state.songId === songId ? state.saved : EMPTY;
  const controller = useRef<AbortController | null>(null);
  useEffect(() => () => controller.current?.abort(), [songId]);

  const approved = useMemo(() => mergeSaved(source, saved), [source, saved]);
  const preview = state.draft ?? saved;
  const lines = useMemo(() => state.draft ? mergeSaved(source, state.draft) : approved, [source, state.draft, approved]);
  const missing = useMemo(() => lines.filter((line) => !line.trans && translatableLang(line.text.trim())).map((line) => line.text), [lines]);

  async function fill(): Promise<boolean> {
    if (!songId || controller.current && !controller.current.signal.aborted) return false;
    const active = new AbortController();
    controller.current = active;
    let translations = preview;
    const update = (patch: Partial<typeof state>) => { if (!active.signal.aborted) setState((now) => now.songId === songId ? { ...now, ...patch } : now); };
    update({ running: true, message: describeProgress(null) });
    try {
      const count = await translateLyrics(source.map((line) => line.text), missing, (text, translation) => { translations = { ...translations, [text]: translation }; },
        { bookId, signal: active.signal, onProgress: (progress) => update({ message: describeProgress(progress) }) });
      const remaining = missing.some(text => !translations[text.trim()]);
      const hint = remaining ? "빈 줄이 남아 있어요. 뜻 채우기를 다시 누르면 이어서 번역해요. " : "";
      update({ message: count ? hint + "자동 번역을 확인해 주세요." : "번역할 수 있는 줄이 없었어요." });
      return count > 0;
    } catch (error) {
      if (!isAbort(error)) update({ message: describeTranslationError(error) });
      return false;
    } finally {
      // 미리보기는 이 화면에만 두고 승인한 번역만 저장한다.
      update({ ...(translations !== preview ? { draft: translations } : {}), running: false });
      active.abort();
    }
  }
  function review(apply: boolean) {
    if (!songId || state.running || !state.draft) return;
    if (apply) writeTranslations(songId, state.draft);
    setState({ songId, saved: apply ? state.draft : saved,
      message: apply ? "적용했어요. OBS에서 번역 표시가 켜져 있으면 방송에도 나가요." : "미리보기를 취소했어요." });
  }
  function clear() {
    if (!songId) return;
    writeTranslations(songId, {});
    setState({ songId, saved: EMPTY, message: "" });
  }

  return { lines: approved, previewLines: lines, control: { canFill: missing.length > 0 && canTranslate(bookId), running: Boolean(state.running), message: state.message,
    review, pending: Boolean(state.draft), hasAuto: Object.keys(saved).length > 0, fill, clear } };
}
export type LyricTranslationControl = ReturnType<typeof useLyricTranslation>["control"];
