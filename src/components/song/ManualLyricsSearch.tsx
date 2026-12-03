import { useState } from "react";
import type { useAutoLyrics } from "../../hooks/useAutoLyrics";
import type { RecordingLyricsResult } from "../../lyrics/types";
import { LyricsCandidatePanel } from "./LyricsCandidatePanel";
import { RecordingLyricsFeedback } from "./RecordingLyricsFeedback";

const input = "mt-1 block w-full rounded-lg border border-current/25 bg-transparent px-3 min-h-[44px] text-[16px]";

export function ManualLyricsSearch({ auto, mrDuration }: { auto: ReturnType<typeof useAutoLyrics>; mrDuration: number }) {
  const [open, setOpen] = useState(false);
  const [title, setTitle] = useState(auto.rawSong?.title ?? "");
  const [artist, setArtist] = useState(auto.rawSong?.artist ?? "");
  const [result, setResult] = useState<RecordingLyricsResult | null>(null);
  const [busy, setBusy] = useState(false);

  async function search() {
    if (busy || auto.listing || auto.searching || !title.trim()) return;
    setBusy(true);
    setResult(null);
    try {
      setResult(await auto.searchForRecording({ title, artist }, true));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="mt-2 rounded-lg border border-current/20 px-3" data-testid="manual-lyrics-search">
      <button type="button" className="min-h-[44px] font-medium" aria-expanded={open} onClick={() => setOpen(!open)}>
        다른 제목·가수로 가사 찾기
      </button>
      {open && <>
        <form className="space-y-2 pb-3" onSubmit={(event) => {
          event.preventDefault();
          void search();
        }}>
          <p className="opacity-75">입력한 제목과 가수는 이 검색에만 사용해요.</p>
          <div className="grid gap-2 sm:grid-cols-2">
            <label>검색할 제목
              <input className={input} value={title} required onChange={(event) => setTitle(event.target.value)} />
            </label>
            <label>검색할 가수
              <input className={input} value={artist} onChange={(event) => setArtist(event.target.value)} />
            </label>
          </div>
          <button type="submit" disabled={busy || auto.listing || auto.searching || !title.trim()}
            className="min-h-[44px] rounded-lg border border-current/30 px-3 font-medium disabled:opacity-40">
            가사 후보 검색
          </button>
          {busy && <p role="status">가사 후보를 찾고 있어요…</p>}
        </form>
        {result && <RecordingLyricsFeedback result={result} />}
        {Boolean(result?.ids.length) && <LyricsCandidatePanel auto={auto} mrDuration={mrDuration} ids={result?.ids.slice(0, 8)} />}
      </>}
    </div>
  );
}
