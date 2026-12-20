import { useEffect, useRef, useState } from "react";
import { supabase } from "../../services/supabaseClient";
import { songRepository } from "../../services/songRepository";
import type { Song } from "../../types/song";
import { describePatch, suggestMetadata, type MetadataInput, type MetadataPatch, type Recording } from "../../utils/songMetadata";
import { notify } from "../ui/feedback";

type Props = { bookId: string } & (
  { song: MetadataInput; apply: (patch: MetadataPatch) => void } |
  { songs: Song[]; reload: () => Promise<void> }
);
type Choice = { records?: Recording[]; selected?: Recording; genre?: string; skip?: boolean };
const button = "rounded-lg border border-white/20 px-3 py-2 text-sm disabled:opacity-50";
const primary = "rounded-lg bg-amber-300 px-3 py-2 text-sm font-semibold text-black disabled:opacity-50";

export function SongMetadata(props: Props) {
  const [open, setOpen] = useState(false);
  return <>
    <button type="button" className="my-2 rounded-full border border-current px-3 py-1.5 text-sm"
      onClick={() => setOpen(true)}>곡 정보 자동 채우기</button>
    {open && <Review {...props} close={() => setOpen(false)} />}
  </>;
}

function Review(props: Props & { close: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const abort = useRef<AbortController | null>(null);
  const [choices, setChoices] = useState<Choice[]>([]);
  const [available, setAvailable] = useState<boolean | undefined>(supabase ? undefined : false);
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState<"lookup" | "save">();
  // Freeze the reviewed selection and revision until the dialog closes.
  const [inputs] = useState<MetadataInput[]>(() => "song" in props ? [props.song] :
    props.songs.filter(s => s.ownerId === props.bookId));
  useEffect(() => {
    const element = dialog.current!;
    element.showModal();
    const check = new AbortController();
    if (supabase) {
      fetch("/api/song-metadata", { signal: AbortSignal.any([check.signal, AbortSignal.timeout(5000)]) })
        .then(response => response.json()).then(data => setAvailable(data.enabled === true))
        .catch(() => { if (!check.signal.aborted) setAvailable(false); });
    }
    return () => { check.abort(); abort.current?.abort(); element.close(); };
  }, []);
  function change(i: number, next: Choice) {
    setChoices(prev => {
      const copy = [...prev];
      copy[i] = { ...prev[i], ...next };
      return copy;
    });
  }
  const rows = inputs.map((song,i) => {
    const choice = choices[i] ?? {};
    const patch = suggestMetadata(song, choice.selected, choice.genre);
    return { song, i, choice, patch, description: describePatch(patch) };
  });
  const selected = rows.filter(r => r.description && !r.choice.skip);
  const targets = rows.filter(r => !r.choice.records && (r.song.bpm == null || !r.song.genre?.trim()) &&
    r.song.title.trim() && r.song.artist.trim());
  async function lookup() {
    setBusy("lookup");
    const controller = new AbortController();
    abort.current = controller;
    try {
      const token = (await supabase?.auth.getSession())?.data.session?.access_token;
      if (!token) { setMessage("외부 검색은 로그인 후 이용할 수 있어요."); return; }
      for (const [n,{ i, song }] of targets.slice(0,10).entries()) {
        setMessage(`검색 중 ${n + 1} / ${Math.min(targets.length,10)}`);
        const response = await fetch("/api/song-metadata", {
          method: "POST", headers: { Authorization: "Bearer " + token, "Content-Type": "application/json" },
          body: JSON.stringify({ bookId: props.bookId, title: song.title, artist: song.artist }),
          signal: AbortSignal.any([controller.signal, AbortSignal.timeout(18000)]),
        });
        if (response.status === 503) { setMessage("외부 검색 연결 전이에요. 내장 사전의 별칭은 적용할 수 있어요."); return; }
        if (!response.ok) throw new Error();
        const { records } = await response.json();
        if (!Array.isArray(records)) throw new Error();
        change(i, { records, selected: records.length === 1 ? records[0] : undefined });
      }
      setMessage("검색 완료 · 제목과 가수가 모두 일치하는 결과만 표시해요.");
    } catch {
      setMessage("검색을 마치지 못했어요. 잠시 후 다시 시도해 주세요.");
    } finally { setBusy(undefined); }
  }
  async function apply() {
    if (!selected.length || busy) return;
    if ("apply" in props) {
      props.apply(selected[0].patch);
      props.close();
      return;
    }
    setBusy("save");
    let saved = 0;
    for (const { song, patch } of selected) {
      try {
        if (await songRepository.fillMetadata(song as Song, patch)) saved++;
      } catch { /* Report partial failures and refresh even when another row fails. */ }
    }
    notify(saved === selected.length ? `${saved}곡의 빈 정보를 채웠어요.` :
      `${saved}곡 저장 · 변경되었거나 저장 실패한 ${selected.length-saved}곡은 다시 확인해 주세요.`, saved === selected.length ? "success" : "error");
    props.close();
    await props.reload();
  }
  return <dialog ref={dialog} aria-label="곡 정보 자동 채우기" onCancel={event => {
    event.preventDefault();
    if (busy !== "save") props.close();
  }} className="m-auto max-h-[88dvh] w-[min(94vw,560px)] rounded-2xl border border-white/15 bg-[#181826] p-5 text-white backdrop:bg-black/70">
    <h2 className="text-lg font-bold">곡 정보 자동 채우기</h2>
    <p className="my-2 text-sm text-slate-300">내장 사전의 다른 표기를 확인하세요. 기존 값은 유지하고 빈칸만 채워요.</p>
    <a className="text-xs underline" href="/music-credits.html" target="_blank" rel="noreferrer">곡 정보 출처</a>
    {available && targets.length > 0 && <p className="mt-2 text-xs leading-relaxed text-slate-300">외부 검색을 누르면 <a className="underline" href="https://getsongbpm.com/" target="_blank" rel="noreferrer">GetSongBPM</a>에 제목과 가수만 전달해요. 앨범은 구분용이며 가수의 대표 장르는 직접 선택해 주세요.</p>}
    {available === false && targets.length > 0 && <p className="mt-2 text-xs text-slate-300">현재는 내장 사전만 이용할 수 있어요. BPM은 곡 수정에서 직접 입력할 수 있어요.</p>}
    {available && targets.length > 0 && <button type="button" className={button + " mt-3"} disabled={!!busy} onClick={lookup}>BPM · 앨범 검색 ({Math.min(targets.length,10)}곡)</button>}
    <p role="status" className="my-2 text-sm text-amber-200">{message}</p>
    <div className="max-h-[42dvh] overflow-auto">
      {rows.map(({ song, i, choice, description }) => <div key={i} className="border-t border-white/10 py-3 text-sm break-words">
        <strong>{song.title} · {song.artist}</strong>
        {choice.records?.length === 0 && <p>일치하는 BPM 정보가 없어요.</p>}
        {choice.records && choice.records.length > 1 && <p>앨범과 빠르기를 확인하고 한 곡을 선택하세요.</p>}
        {choice.records?.map((record,n) => <button type="button" key={n} aria-pressed={choice.selected === record}
          disabled={!!busy} className={button + " mt-2 block text-left aria-pressed:border-amber-300 aria-pressed:text-amber-200"}
          onClick={() => change(i, { selected: choice.selected === record ? undefined : record, genre: undefined })}>
          {record.title} · {record.artist} / {record.album || "앨범 미상"} · {record.bpm} BPM
        </button>)}
        {!song.genre?.trim() && !!choice.selected?.genres.length && <select aria-label={song.title + " 장르"} className="mt-2 max-w-full rounded bg-slate-800 p-2"
          value={choice.genre ?? ""} disabled={!!busy} onChange={e => change(i, { genre: e.target.value })}>
          <option value="">가수 대표 장르 적용 안 함</option>
          {choice.selected.genres.map(g => <option key={g}>{g}</option>)}
        </select>}
        {description ? <label className="mt-2 flex items-start gap-2 text-amber-200">
          <input type="checkbox" disabled={!!busy} checked={!choice.skip} onChange={e => change(i,{ skip: !e.target.checked })} className="mt-1" />
          {description}</label> : <p className="text-slate-400">채울 정보가 없어요.</p>}
      </div>)}
    </div>
    <div className="mt-3 flex flex-wrap justify-end gap-2">
      <button type="button" className={button} disabled={busy === "save"} onClick={props.close}>닫기</button>
      <button type="button" className={primary} disabled={!!busy || !selected.length} onClick={apply}>
        {"apply" in props ? "입력란에 반영" : busy === "save" ? "저장 중…" : `선택한 ${selected.length}곡 저장`}
      </button>
    </div>
  </dialog>;
}
