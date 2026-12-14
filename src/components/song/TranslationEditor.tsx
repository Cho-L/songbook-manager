import { useState } from "react";
import { editTranslations, translationRows } from "../../utils/lyrics";

export function TranslationEditor({ raw, onChange }: { raw: string; onChange: (text: string) => void }) {
  const [open, setOpen] = useState(false);
  const [paste, setPaste] = useState("");
  const rows = open ? translationRows(raw) : [];
  const values = paste.replace(/\r?\n$/, "").split(/\r?\n/);
  const ready = values.length === rows.length && !!paste.trim();

  return (
    <details className="mt-3 rounded-xl border border-white/20 bg-[#171923] p-4 text-sm text-white" onToggle={(e) => setOpen(e.currentTarget.open)}>
      <summary className="cursor-pointer font-semibold">가사 번역 · 한국어 직접 입력</summary>
      {open && (!rows.length ? <p className="mt-3">위 가사 칸에 원문을 먼저 입력하세요.</p> : <>
        <p className="my-3 text-xs leading-relaxed text-[#ddd9ec]">입력한 번역은 가사에 함께 저장돼요. 곡 저장 후 OBS에서 번역을 켜면 시간 정보가 있는 줄에 맞춰 나와요.</p>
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
