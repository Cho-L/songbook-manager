import { useState } from "react";
import type { Song } from "../../types/song";
import { parseReadingBackup, readingKey, writeReading, type SongReading } from "../../utils/songReading";
import { confirmAsync, notify } from "../ui/feedback";

const action = "min-h-10 rounded-lg border border-white/20 px-3 text-sm hover:bg-white/10 disabled:opacity-40";
const sizes = ["작게", "보통", "크게", "아주 크게"];

export function ReadingManager({ owner, songs, saved }: {
  owner: string; songs: Song[]; saved: Map<string,SongReading>;
}) {
  const [source, setSource] = useState("");
  const [target, setTarget] = useState("");
  const [open, setOpen] = useState(false);
  const [restoreMessage, setRestoreMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const from = saved.has(source) ? source : saved.keys().next().value;
  const selected = from && saved.get(from);
  const available = songs.filter(song => !saved.has(song.id));
  const name = (song: Song) => song.title + " · " + song.artist;
  const key = (id: string) => readingKey(owner, owner, id)!;

  function download() {
    const data = {format:"songbook-reading-v1", owner, songs:Array.from(saved, ([id,value]) => ({id,value}))};
    const url = URL.createObjectURL(new Blob([JSON.stringify(data)], {type:"application/json"}));
    const a = document.createElement("a");
    a.href = url;
    a.download = "songbook-reading.json";
    a.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 30000);
  }

  async function restore(file: File) {
    setBusy(true);
    setRestoreMessage("");
    try {
      if (file.size > 5_000_000) return notify("5MB 이하의 설정 파일을 선택해 주세요.", "error");
      const incoming = parseReadingBackup(await file.text(), owner, new Set(available.map(s => s.id)));
      if (!incoming.size) return notify("추가할 설정이 없어요. 기존 설정과 노래책에 없는 곡은 건너뛰어요.", "info");
      if (!await confirmAsync({title:"화면 설정 복원", message:`이 브라우저에 ${incoming.size}곡의 설정을 추가할까요? 기존 설정은 유지돼요.`,confirmLabel:"복원"})) return;
      let added = 0;
      let skipped = 0;
      try {
        for (const [id,value] of incoming) {
          if (await writeReading(key(id), {type:"create",value})) added++;
          else skipped++;
        }
      } catch {
        setRestoreMessage(`${added}곡 복원 · ${skipped}곡 유지 · ${incoming.size - added - skipped}곡 남음. 브라우저의 저장 공간과 권한을 확인한 뒤 같은 파일을 다시 선택하세요. 이미 저장된 곡은 건너뛰어요.`);
        return;
      }
      notify(`${added}곡 복원 · 기존 설정은 유지했어요.`);
    } catch {
      setRestoreMessage("파일을 읽지 못했어요. 이 노래책에서 백업한 설정 파일인지 확인해 주세요.");
    } finally { setBusy(false); }
  }

  async function change(remove: boolean) {
    if (!from || !selected) return;
    if (remove && !await confirmAsync({title:"곡별 설정 해제", message:"이 곡의 내 화면 설정만 지울까요? 가사와 싱크는 유지돼요.", confirmLabel:"해제"})) return;
    try {
      if (remove) {
        if (!await writeReading(key(from), { type: "remove", expected: selected })) {
          return notify("다른 탭에서 설정이 바뀌어 해제하지 않았어요. 다시 확인해 주세요.", "info");
        }
      } else {
        if (!available.some(song => song.id === target)) return;
        if (!await writeReading(key(target), {type:"create",value:selected})) return notify("이미 설정이 있어요.", "info");
        setTarget("");
      }
      notify(remove ? "설정을 해제했어요." : "설정을 복사했어요.");
    } catch { notify("이 브라우저의 저장 공간을 확인해 주세요.", "error"); }
  }

  return <details onToggle={event => setOpen(event.currentTarget.open)} className="mt-3 border-t border-white/10 pt-2">
    <summary className="cursor-pointer py-2 text-sm font-semibold">곡별 설정 관리 · {saved.size}곡</summary>
    <p className="mb-3 text-xs leading-relaxed text-[#d4c6e8]">내 브라우저의 글자 크기와 발음·번역 표시만 저장해요. 백업 파일에는 노래책과 곡 ID가 포함돼요. 같은 노래책에서만 복원할 수 있어요.</p>
    {open && selected && <div className="mb-3 space-y-2">
      <select aria-label="저장된 곡 설정" value={from} onChange={e => setSource(e.target.value)} className="w-full rounded-lg bg-[#302842] p-2 text-sm">
        {songs.filter(s => saved.has(s.id)).map(s => <option key={s.id} value={s.id}>{name(s)}</option>)}
      </select>
      <p className="text-xs text-[#d4c6e8]">일반 {sizes[selected.size]} · 집중 {sizes[selected.focus]} · {selected.pron ? selected.first ? "발음 우선" : "발음 표시" : "발음 숨김"} · 번역 {selected.trans ? "표시" : "숨김"}</p>
      {!!available.length && <div className="flex gap-2">
        <select aria-label="설정을 복사할 곡" className="min-w-0 flex-1 rounded-lg bg-[#302842] p-2 text-sm" value={target} onChange={e=>setTarget(e.target.value)}>
          <option value="">복사할 곡 선택</option>
          {available.map(s=><option key={s.id} value={s.id}>{name(s)}</option>)}
        </select>
        <button type="button" className={action} disabled={busy || !target} onClick={()=>void change(false)}>복사</button>
      </div>}
      <button type="button" className="py-2 text-xs text-[#ffd4b4] underline" disabled={busy} onClick={()=>void change(true)}>선택한 곡 설정 해제</button>
    </div>}
    <div className="flex flex-wrap items-center gap-2">
      <button type="button" className={action} disabled={busy || !saved.size} onClick={download}>설정 백업</button>
      <label className={action+" inline-flex cursor-pointer items-center focus-within:outline"}>
        {busy ? "확인 중…" : "파일에서 복원"}
        <input className="sr-only" type="file" disabled={busy} accept=".json,application/json" onChange={e => {
          const file = e.target.files?.[0]; e.target.value = ""; if (file) void restore(file);
        }}/>
      </label>
    </div>
    {restoreMessage && <p role="alert" className="mt-2 text-sm text-amber-100">{restoreMessage}</p>}
  </details>;
}
