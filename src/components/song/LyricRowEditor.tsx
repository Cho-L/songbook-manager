import { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Check, Columns3, Monitor, RotateCcw, X } from "lucide-react";
import { formatTimestamp } from "../../lyrics/lrc";
import { editLyricRows, lyricRowError, parseLyrics, type EditableLyric } from "../../utils/lyrics";
import { presetTracks, trackPresets, type TrackPreset } from "../../utils/lyricTracks";
import { CaptionBlock } from "../overlay/CaptionBlock";
import "./LyricRowEditor.css";

interface Props {
  raw: string;
  onChange: (value: string) => void;
}

const fields = [["text", "원문"], ["pron", "발음"], ["trans", "번역"]] as const;
const previewSettings = { preset: "banner", lyricsMode: "current", lineHeight: 135, letterSpacing: 0 } as const;

export function LyricRowEditor({ raw, onChange }: Props) {
  const [open, setOpen] = useState(false);
  const count = useMemo(() => parseLyrics(raw).filter(line => line.text.trim()).length, [raw]);
  return <>
    <button className="lyric-row-open" type="button" disabled={!count} onClick={() => setOpen(true)}>
      <Columns3 size={18}/>줄별 편집 · 자막 미리보기
      <span>{count ? `${count}줄` : "원문을 먼저 입력하세요"}</span>
    </button>
    {open && createPortal(<RowDialog raw={raw} onChange={onChange} close={() => setOpen(false)}/>, document.body)}
  </>;
}

function RowDialog({raw, onChange, close}: Props & {close: () => void}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const rows = useMemo(() => parseLyrics(raw).map((line, index) => ({ ...line, index })).filter(line => line.text.trim()), [raw]);
  const [changes, setChanges] = useState(new Map<number, EditableLyric>());
  const [active, setActive] = useState(0);
  const [preset, setPreset] = useState<TrackPreset>("triple");
  const [pasteWarning, setPasteWarning] = useState(false);
  const [discard, setDiscard] = useState(false);
  const current = rows[active];
  const draft = changes.get(current.index) ?? current;
  const invalid = [...changes.values()].some(row => lyricRowError(row));
  const tracks = useMemo(() => presetTracks(preset), [preset]);
  const missing = !tracks.some(track => track.visible && draft[track.id === "original" ? "text" : track.id]?.trim());

  useEffect(() => {
    const modal = dialog.current!;
    modal.showModal();
    return () => modal.close();
  }, []);

  function edit(i: number, key: keyof EditableLyric, value: string) {
    setDiscard(false);
    setPasteWarning(false);
    const source = rows[i];
    const next = new Map(changes);
    const item = { ...(next.get(source.index) ?? source), [key]: value };
    if (fields.every(([field]) => (item[field] ?? "") === (source[field] ?? ""))) next.delete(source.index);
    else next.set(source.index, item);
    setChanges(next);
  }

  function cancel() {
    if (changes.size) setDiscard(true);
    else close();
  }

  return <dialog ref={dialog} className="lyric-workbench" aria-labelledby="lyric-row-heading"
    onCancel={event => { event.preventDefault(); if (discard) setDiscard(false); else cancel(); }}>
    <div className="lw-top">
      <h2 id="lyric-row-heading">가사 줄별 편집</h2>
      <button type="button" aria-label="편집 닫기" onClick={cancel}><X size={20}/></button>
    </div>
    <div className="lw-preview">
      <div className="lw-tools">
        <span><Monitor size={16}/>자막 미리보기 · {active+1} / {rows.length}</span>
        <select aria-label="자막 미리보기 구성" value={preset} onChange={e => setPreset(e.target.value as TrackPreset)}>
          {Object.entries(trackPresets).map(([id, [name]]) => <option key={id} value={id}>{name}</option>)}
        </select>
      </div>
      <div className="lw-screen">
        {!draft.text.trim() || missing ? <small>선택한 자막에 표시할 내용이 없어요.</small> :
          <CaptionBlock state={{lines:[draft.text], pron:[draft.pron ?? ""], trans:[draft.trans ?? ""], lineIndex:0}}
            settings={previewSettings} rows={tracks} size={1} heightEm={5} prev={-1} next={-1}
            color="#ffffff" highlight="#ffda84" align="center"/>}
      </div>
      <p>{current.time === null ? "싱크 없음 · 자동 표시에는 시간 정보가 필요해요." : "선택한 줄의 자막 예시예요."} 실제 방송과 OBS 설정에는 영향이 없어요.</p>
    </div>
    <div className="lw-scroll">
      <div className="lw-row lw-labels" aria-hidden="true"><span>순서 / 시간</span>{fields.map(([key,label]) => <span key={key}>{label}</span>)}</div>
      {rows.map((row, i) => {
        const item = changes.get(row.index) ?? row;
        const error = changes.has(row.index) && lyricRowError(item);
        return <div key={row.index} className="lw-row" data-selected={active === i} onFocus={() => { setActive(i); setPasteWarning(false); }}>
          <button type="button" aria-label={`${i+1}번째 줄 미리보기`} aria-pressed={active === i} onClick={() => setActive(i)}>
            {String(i+1).padStart(2,"0")} {changes.has(row.index) && "•"}
            <small>{row.time === null ? "싱크 없음" : formatTimestamp(row.time).slice(0,8)}</small>
          </button>
          {fields.map(([key, label]) => <label key={key}>
            <span>{label}</span>
            <input aria-label={`${i+1}번째 줄 ${label}`} value={item[key] ?? ""} placeholder={label + " 입력"}
              onPaste={event => {
                // Text inputs silently remove newlines and join separate lyrics.
                if (/[\r\n]/.test(event.clipboardData.getData("text/plain"))) {
                  event.preventDefault();
                  setPasteWarning(true);
                }
              }}
              onChange={e => edit(i, key, e.target.value)}
              onKeyDown={e => {
                if (e.key !== "Enter" || e.nativeEvent.isComposing) return;
                const target = e.currentTarget.closest(".lw-row")?.nextElementSibling;
                target?.querySelectorAll("input")[fields.findIndex(([field]) => field === key)]?.focus();
              }}/>
          </label>)}
          <button type="button" disabled={!changes.has(row.index)} aria-label={`${i+1}번째 줄 되돌리기`} title="이 줄 되돌리기"
            onClick={() => { const next = new Map(changes); next.delete(row.index); setChanges(next); setDiscard(false); }}><RotateCcw size={16}/></button>
          {active === i && pasteWarning && <p role="alert">한 줄씩 붙여 넣어 주세요. 여러 줄은 전체 가사 칸이나 가사 번역에서 입력하세요.</p>}
          {error && <p role="alert">{error}</p>}
        </div>;
      })}
    </div>
    <div className="lw-bottom">
      {discard ? <>
        <span role="alert">수정한 {changes.size}줄을 버릴까요?</span>
        <button type="button" onClick={close}>변경 버리기</button>
        <button type="button" onClick={() => setDiscard(false)}>계속 편집</button>
      </> : <>
        <span>{invalid ? "표시된 원문을 확인하세요." : "적용한 뒤 곡 화면에서 저장하세요."}</span>
        <button type="button" onClick={cancel}>취소</button>
        <button type="button" disabled={!changes.size || invalid} onClick={() => {
          onChange(editLyricRows(raw, changes));
          close();
        }}><Check size={17}/>{changes.size}줄 적용</button>
      </>}
    </div>
  </dialog>;
}
