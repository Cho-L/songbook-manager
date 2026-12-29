import { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import type { Song } from "../types/song";
import type { Sheet } from "../utils/broadcastChapters";
import type { Playlist } from "../types/playlist";
import { archiveKey, parseArchive } from "../utils/broadcastArchive";
import { nextShow } from "../utils/nextShow";
import { createSetlist } from "../services/createSetlist";

export function NextShow({book, sheet, songs}: {book: string; sheet: Sheet; songs: Song[]}) {
  const [archive] = useState(() => {
    try { return parseArchive(localStorage.getItem(archiveKey(book))); }
    catch { return null; }
  });
  const {unique, previous, picks} = useMemo(() => nextShow(book,
    {start: sheet.start, end: sheet.end ?? sheet.start, tracks: sheet.tracks ?? []}, archive ?? [], songs
  ), [book, sheet, archive, songs]);
  const [selected, setSelected] = useState<string[]>([]);
  const [saved, setSaved] = useState<Playlist>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(false);
  const ids = picks.map(p => p.song.id).filter(id => selected.includes(id));
  async function save() {
    if (busy || saved || !ids.length) return;
    setBusy(true);
    setError(false);
    try { setSaved(await createSetlist(book, "다음 방송 후보", ids)); }
    catch { setError(true); }
    finally { setBusy(false); }
  }

  return <section className="next-show" aria-label="다음 방송 추천">
    <h3>이번 방송에서 고른 곡 <b>{unique}곡</b></h3>
    <p>같은 곡은 한 번만 세요.{previous !== null && ` 직전 보관 방송에서는 ${previous}곡을 골랐어요.`}</p>
    {!archive && <p role="alert">보관함을 읽지 못해 이번 선곡만 참고했어요.</p>}
    {saved ? <div role="status">플레이리스트로 저장했어요. <Link to={`/books/${book}/playlists/${saved.id}`}>다음 방송 후보 열기 ↗</Link></div>
      : picks.length ? <>
        <h3>다음 방송에 어때요?</h3>
        <p>{previous !== null && "보관 기록에서 오래 쉬었던 곡을 먼저 보여드려요. "}다음에 부를 곡만 선택하세요.</p>
        {picks.map(({song,reason}) => <label key={song.id}>
          <input type="checkbox" disabled={busy} checked={selected.includes(song.id)}
            onChange={e => setSelected(e.target.checked ? [...selected, song.id] : selected.filter(id => id !== song.id))}/>
          <span><strong>{song.title}</strong> · {song.artist}<span>{reason}</span></span>
        </label>)}
        <button type="button" className="primary" disabled={busy || !ids.length} onClick={save}>
          {busy ? "저장 중…" : `선택한 ${ids.length}곡으로 새 플레이리스트 만들기`}
        </button>
        {error && <p role="alert">저장하지 못했어요. 플레이리스트 목록을 확인한 뒤 다시 시도하세요.</p>}
      </> : <p>{unique ? "다음에 추천할 다른 곡을 찾지 못했어요. 이전 방송을 보관하거나 같은 가수의 다른 곡을 등록해 보세요." : "선곡 기록이 없어요. 외부 반주를 쓸 때는 방송 챕터에서 ‘지금 곡 추가’를 눌러 주세요."}</p>}
  </section>;
}
