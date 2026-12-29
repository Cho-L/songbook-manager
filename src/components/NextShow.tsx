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
  const {unique, previous, repeated, picks, frequent, artist} = useMemo(() => nextShow(book,
    {start: sheet.start, end: sheet.end ?? sheet.start, tracks: sheet.tracks ?? []}, archive ?? [], songs
  ), [book, sheet, archive, songs]);
  const [mode, setMode] = useState("default");
  const groups = [
    { id: "default", title: "오래 쉰 곡 우선", list: picks },
    { id: "frequent", title: "자주 고른 곡", list: frequent },
    { id: "artist", title: "이번 가수의 다른 곡", list: artist },
  ].filter(({ id, list }) => id === "default" || (list.length > 0 &&
    (list.length !== picks.length || list.some((c, i) => c.song.id !== picks[i].song.id))));
  const current = groups.find(group => group.id === mode) ?? groups[0];
  const [selected, setSelected] = useState<string[]>([]);
  const [saved, setSaved] = useState<Playlist>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(false);
  // Keep earlier selections visible and save in selection order across filters.
  const available = new Map(groups.flatMap(group => group.list.map(c => [c.song.id, c] as const)));
  const ids = selected.filter(id => available.has(id));
  const extra = ids.flatMap(id => {
    const item = available.get(id);
    return item && !current.list.some(c => c.song.id === id) ? [{ ...item, reason: "다른 기준에서 선택한 곡" }] : [];
  });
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
    {previous !== null && repeated !== null && unique > 0 ? <>
      <p>직전 보관 방송 {previous}곡과 비교했어요. 같은 곡은 한 번만 세요.</p>
      <div className="show-comparison">
        <span>두 방송 모두 <b>{repeated}곡</b></span>
        <span>이번에만 <b>{unique - repeated}곡</b></span>
        <span>직전에만 <b>{previous - repeated}곡</b></span>
      </div>
    </> : <p>같은 곡은 한 번만 세요.{archive && unique > 0 ? " 선곡을 보관하면 다음 방송부터 비교할 수 있어요." : ""}</p>}
    {!archive && <p role="alert">보관함을 읽지 못해 이번 선곡만 참고했어요.</p>}
    {saved ? <div role="status">플레이리스트로 저장했어요. <Link to={`/books/${book}/playlists/${saved.id}`}>다음 방송 후보 열기 ↗</Link></div>
      : picks.length ? <>
        <h3>다음 방송에 어때요?</h3>
        {groups.length > 1 && <select aria-label="추천 기준" value={current.id} disabled={busy}
          onChange={e => setMode(e.target.value)}>
          {groups.map(group => <option key={group.id} value={group.id}>{group.title}</option>)}
        </select>}
        <p>이번 선곡은 제외했어요. 선택한 순서로 저장돼요.</p>
        {[...current.list, ...extra].map(({song,reason}) => <label key={song.id}>
          <input type="checkbox" disabled={busy} checked={selected.includes(song.id)}
            onChange={e => setSelected(e.target.checked ? [...selected, song.id] : selected.filter(id => id !== song.id))}/>
          <span><strong>{song.title}</strong> · {song.artist}<span>{reason}</span></span>
        </label>)}
        <button type="button" className="primary" disabled={busy || !ids.length} onClick={save}>
          {busy ? "저장 중…" : `선택한 ${ids.length}곡으로 새 플레이리스트 만들기`}
        </button>
        {error && <p role="alert">저장하지 못했어요. 플레이리스트 목록을 확인한 뒤 다시 시도하세요.</p>}
      </> : <p>{unique ? "다음에 추천할 다른 곡을 찾지 못했어요. 이전 방송을 보관하거나 같은 가수의 다른 곡을 등록해 보세요." : "선곡 기록이 없어요. 다음 방송에서는 챕터 기록 중에 ‘지금 곡 추가’를 눌러 주세요."}</p>}
  </section>;
}
