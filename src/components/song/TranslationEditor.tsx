import { useEffect, useRef, useState } from "react";
import { describeProgress, describeTranslationError } from "../../hooks/useLyricTranslation";
import { isAbort } from "../../lyrics/errors";
import { translatableLang } from "../../lyrics/translate";
import { canTranslate, translateLyrics } from "../../services/lyricsTranslation";
import { editTranslations, translationRows } from "../../utils/lyrics";

export function TranslationEditor({ raw, onChange, bookId }: { raw: string; onChange: (text: string) => void; bookId?: string }) {
  const [open, setOpen] = useState(false);
  const [paste, setPaste] = useState("");
  const rows = open ? translationRows(raw) : [];
  const values = paste.replace(/\r?\n$/, "").split(/\r?\n/);
  const ready = values.length === rows.length && !!paste.trim();
  const [message, setMessage] = useState("");
  const [running, setRunning] = useState(false);
  // 번역하는 동안 고친 가사나 뜻을 덮어쓰지 않도록 끝났을 때의 최신 값에 채운다.
  const latest = useRef({ raw, onChange });
  useEffect(() => { latest.current = { raw, onChange }; });
  const controller = useRef<AbortController | null>(null);
  useEffect(() => () => controller.current?.abort(), []);
  const empty = rows.filter((row) => !row.value.trim() && translatableLang(row.text.trim()));

  async function fill() {
    const active = new AbortController();
    controller.current = active;
    const found = new Map<string, string>();
    setRunning(true);
    setMessage(describeProgress(null));
    let note: string;
    try {
      await translateLyrics(rows.map((row) => row.text), empty.map((row) => row.text), (text, translation) => found.set(text, translation),
        { bookId, signal: active.signal, onProgress: (progress) => { if (!active.signal.aborted) setMessage(describeProgress(progress)); } });
      note = "";
    } catch (error) {
      if (isAbort(error) || active.signal.aborted) return;
      note = describeTranslationError(error) + " ";
    }
    if (active.signal.aborted) return;
    const now = latest.current;
    const changes = new Map(translationRows(now.raw).flatMap((row) => {
      const translation = row.value.trim() ? undefined : found.get(row.text.trim());
      return translation ? [[row.index, translation] as const] : [];
    }));
    if (changes.size) now.onChange(editTranslations(now.raw, changes));
    const hint = !note && changes.size < empty.length ? "남은 줄은 한 번 더 눌러 채워 주세요. " : "";
    setMessage(changes.size ? `${note}${changes.size}줄을 채웠어요. ${hint}자동 번역이라 틀릴 수 있으니 훑어보고 저장해 주세요.` : note || "새로 채울 수 있는 줄이 없었어요.");
    setRunning(false);
  }

  return (
    <details className="mt-3 rounded-xl border border-white/20 bg-[#171923] p-4 text-sm text-white" onToggle={(e) => setOpen(e.currentTarget.open)}>
      <summary className="cursor-pointer font-semibold">가사 번역 · 한국어 뜻</summary>
      {open && (!rows.length ? <p className="mt-3">위 가사 칸에 원문을 먼저 입력하세요.</p> : <>
        <p className="my-3 text-xs leading-relaxed text-[#ddd9ec]">입력한 번역은 가사에 함께 저장돼요. 곡 저장 후 OBS에서 번역을 켜면 시간 정보가 있는 줄에 맞춰 나와요.</p>
        {canTranslate(bookId) ? (empty.length > 0 || running) && (
          <button type="button" className="mb-3 min-h-11 rounded-lg bg-white px-3 py-2 font-semibold text-black disabled:opacity-50" disabled={running} onClick={() => void fill()}>
            {running ? "채우는 중" : `빈 ${empty.length}줄 뜻 자동으로 채우기`}
          </button>
        ) : empty.length > 0 && <p className="mb-3 text-xs text-[#ddd9ec]">PC용 크롬 138이나 엣지 148 이상에서는 일본어와 영어 가사의 뜻을 자동으로 채울 수 있어요.</p>}
        {message && <p role="status" className="mb-3 break-keep">{message}</p>}
        <details className="mb-3">
          <summary className="cursor-pointer">여러 줄 붙여넣기</summary>
          <textarea className="my-2 min-h-24 w-full rounded-lg border border-white/20 bg-[#262938] p-2"
            aria-label="여러 줄 번역" placeholder="원문 한 줄당 번역 한 줄을 붙여넣으세요. 빈 줄은 기존 번역을 유지해요."
            value={paste} onChange={(e) => setPaste(e.target.value)} />
          <p role="status">원문 {rows.length}줄 · 번역 {paste ? values.length : 0}줄</p>
          <button type="button" className="mt-2 rounded-lg bg-white px-3 py-2 text-black disabled:opacity-50" disabled={!ready}
            onClick={() => {
              const changes = new Map<number, string>();
              rows.forEach(({ index }, i) => { if (values[i]?.trim()) changes.set(index, values[i]); });
              onChange(editTranslations(raw, changes));
              setPaste("");
            }}>입력한 줄 덮어쓰기</button>
        </details>
        <div className="max-h-80 space-y-3 overflow-y-auto pr-2">
          {rows.map(({ index, text, pron, value, time }, i) => (
            <label key={index} className="block">
              <span className="break-words">{i+1}. {text} {time === null && <small>· 싱크 없음</small>}</span>
              {pron && <span className="block break-words text-xs text-[#ddd9ec]">{pron}</span>}
              <input aria-label={`${i+1}번째 줄 번역`} value={value} placeholder="한국어 번역"
                className="mt-1 w-full rounded-lg border border-white/20 bg-[#262938] p-2"
                onChange={(e) => onChange(editTranslations(raw, new Map([[index, e.target.value]])))} />
            </label>
          ))}
        </div>
      </>)}
    </details>
  );
}
