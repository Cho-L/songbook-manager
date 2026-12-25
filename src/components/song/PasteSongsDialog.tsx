import { useEffect, useMemo, useRef, useState } from "react";
import { X } from "lucide-react";
import type { Song, SongFormInput } from "../../types/song";
import { toExistingSongSummaries } from "../../utils/importNormalize";
import { parsePastedSongs, PASTE_LIMIT, type PasteOrder } from "../../utils/pasteSongs";
import "./PasteSongsDialog.css";

interface PasteSongsDialogProps {
  songs: Song[];
  /** 저장에 실패하면 오류를 던진다. 그러면 창과 붙여넣은 글이 그대로 남는다. */
  onAdd: (songs: SongFormInput[]) => Promise<void>;
  onClose: () => void;
}

const ORDERS: { value: PasteOrder; label: string }[] = [
  { value: "title-first", label: "제목 - 가수" },
  { value: "artist-first", label: "가수 - 제목" },
];

export function PasteSongsDialog({ songs, onAdd, onClose }: PasteSongsDialogProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const [text, setText] = useState("");
  const [order, setOrder] = useState<PasteOrder>("title-first");
  const [includeNoArtist, setIncludeNoArtist] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [confirmClose, setConfirmClose] = useState(false);

  useEffect(() => {
    dialogRef.current?.showModal();
  }, []);

  const parsed = useMemo(() => parsePastedSongs(text, order, toExistingSongSummaries(songs)), [text, order, songs]);
  const toAdd = includeNoArtist ? [...parsed.ready, ...parsed.noArtist] : parsed.ready;
  const shown = [...parsed.ready, ...parsed.noArtist];
  const hasText = text.trim() !== "";

  function requestClose() {
    if (saving) return;
    if (hasText && !confirmClose) setConfirmClose(true);
    else onClose();
  }

  async function add() {
    setSaving(true);
    setError(null);
    try {
      await onAdd(toAdd);
      onClose();
    } catch (e) {
      // 한 번에 저장하므로 실패하면 한 곡도 들어가지 않는다. 그대로 다시 시도할 수 있다.
      setError(e instanceof Error ? e.message : "곡을 추가하지 못했어요. 잠시 뒤 다시 시도해 주세요.");
      setSaving(false);
    }
  }

  return (
    <dialog ref={dialogRef} className="paste-songs" aria-labelledby="paste-songs-title"
      onCancel={(event) => { event.preventDefault(); requestClose(); }}>
      <header>
        <h2 id="paste-songs-title">곡 목록 붙여넣기</h2>
        <button type="button" className="paste-close" aria-label="닫기" onClick={requestClose} disabled={saving}><X size={20} aria-hidden /></button>
      </header>
      <div className="paste-body">
        <p>메모장, 엑셀, 노션에 있는 목록을 복사해서 그대로 붙여넣으세요. 한 줄에 한 곡이면 돼요.</p>
        <textarea aria-label="곡 목록" rows={6} value={text} disabled={saving} spellCheck={false}
          placeholder={order === "title-first" ? "밤편지 - 아이유\n주저하는 연인들을 위해 - 잔나비" : "아이유 - 밤편지\n잔나비 - 주저하는 연인들을 위해"}
          onChange={(event) => { setText(event.target.value); setConfirmClose(false); setError(null); }} />
        {!parsed.hasHeader && (
          <div className="paste-order" role="group" aria-label="적힌 순서">
            {ORDERS.map(({ value, label }) => (
              <button key={value} type="button" aria-pressed={order === value} disabled={saving} onClick={() => setOrder(value)}>{label}</button>
            ))}
          </div>
        )}
        {hasText && (
          <>
            <p role="status" className="paste-count">
              새로 추가할 곡 <strong>{toAdd.length}</strong>
              {parsed.duplicates > 0 && ` · 중복 ${parsed.duplicates}곡 제외`}
              {parsed.unreadable > 0 && ` · 제목이 없는 ${parsed.unreadable}줄 제외`}
            </p>
            {parsed.overLimit && <p className="paste-warning">한 번에 {PASTE_LIMIT.toLocaleString()}곡까지 읽어요. 나머지는 추가한 뒤 다시 붙여넣어 주세요.</p>}
            {parsed.noArtist.length > 0 && (
              <label className="paste-warning">
                <input type="checkbox" checked={includeNoArtist} disabled={saving} onChange={(event) => setIncludeNoArtist(event.target.checked)} />
                가수를 찾지 못한 {parsed.noArtist.length}곡도 추가할게요. 가수는 나중에 채울 수 있어요.
              </label>
            )}
            {shown.length > 0 && (
              <div className="paste-preview" tabIndex={0} role="region" aria-label="읽은 곡 미리보기">
                <table>
                  <thead><tr><th scope="col">제목</th><th scope="col">가수</th></tr></thead>
                  <tbody>
                    {shown.map((song, index) => (
                      <tr key={index}><td>{song.title}</td><td>{song.artist || <span className="paste-missing">없음</span>}</td></tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </>
        )}
      </div>
      <footer>
        {error && <p role="alert">{error}</p>}
        {confirmClose && <p role="alert">붙여넣은 목록은 저장되지 않아요. 닫으려면 한 번 더 눌러 주세요.</p>}
        <button type="button" onClick={requestClose} disabled={saving}>{confirmClose ? "저장하지 않고 닫기" : "취소"}</button>
        <button type="button" className="paste-add" onClick={() => void add()} disabled={saving || toAdd.length === 0}>
          {saving ? "추가하는 중..." : toAdd.length ? `${toAdd.length}곡 추가` : "추가할 곡 없음"}
        </button>
      </footer>
    </dialog>
  );
}
