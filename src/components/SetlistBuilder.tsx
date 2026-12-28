import { useEffect, useMemo, useRef, useState } from "react";
import { ListMusic, RefreshCw, Shuffle, X } from "lucide-react";
import { notify } from "./ui/feedback";
import { useArchive } from "../hooks/useDirectPlays";
import { playlistRepository } from "../services/playlistRepository";
import { getAdminRequestRepository } from "../services/songRequestRepository";
import type { Playlist } from "../types/playlist";
import type { Song } from "../types/song";
import { directRows } from "../utils/directPerformances";
import { STATS_LIMIT, type StatRow } from "../utils/requestStats";
import { REST_DAYS, planCandidates, planSetlist, readStrains, saveStrain, songStrain, swapSong, type SetlistPlan, type Strain, type VoiceCondition } from "../utils/setlistPlan";

const conditions = [["good", "좋아요"], ["normal", "보통이에요"], ["tired", "좀 무리예요"]] as const;
const strainLabels = [[1, "편함"], [2, "보통"], [3, "힘듦"]] as const;
const choice = "min-h-11 rounded-xl border border-white/10 px-2 text-xs font-medium text-[#ddd0eb] aria-pressed:border-[#c19bec] aria-pressed:bg-[#38264d] aria-pressed:text-white";
const field = "min-h-11 w-full rounded-xl border border-white/15 bg-[#13101d] px-3 text-sm text-[#f5edf9]";

export function SetlistBuilder({ bookId, songs, onSaved }: {
  bookId: string; songs: Song[]; onSaved: (playlist: Playlist) => void;
}) {
  const { plays, failed: archiveFailed, loading } = useArchive(bookId);
  const [snapshot, setSnapshot] = useState<{ rows: StatRow[]; time: number; failed: boolean }>();
  const [strains, setStrains] = useState(() => readStrains(bookId));
  const [condition, setCondition] = useState<VoiceCondition>("normal");
  const [minutes, setMinutes] = useState(60);
  const [minutesPerSong, setMinutesPerSong] = useState(6);
  const [plan, setPlan] = useState<SetlistPlan>();
  const [avoid, setAvoid] = useState<ReadonlySet<string>>(new Set());
  const [saving, setSaving] = useState(false);
  const result = useRef<HTMLHeadingElement>(null);

  useEffect(() => {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 8000);
    let current = true;
    getAdminRequestRepository().recentForStats(bookId, controller.signal).then(rows => {
      if (current) setSnapshot({ rows, time: Date.now(), failed: false });
    }).catch(() => {
      if (current) setSnapshot({ rows: [], time: Date.now(), failed: true });
    }).finally(() => clearTimeout(timer));
    return () => { current = false; clearTimeout(timer); controller.abort(); };
  }, [bookId]);

  const candidates = useMemo(() => {
    if (!snapshot) return [];
    const now = Math.max(snapshot.time, plays.at(-1)?.time ?? 0);
    return planCandidates(songs, bookId, [...snapshot.rows.slice(0, STATS_LIMIT), ...directRows(plays, songs, bookId)], strains, now);
  }, [bookId, plays, snapshot, songs, strains]);

  if (!snapshot || loading) return <p role="status" className="py-3 text-sm text-[#c5b7d6]">부른 기록을 확인하고 있어요…</p>;

  const items = plan?.items.map(item => ({ ...item, ...songStrain(item.song, strains) })) ?? [];
  const guessed = items.filter(item => item.guessed).length;

  function build() {
    setAvoid(new Set());
    setPlan(planSetlist(candidates, { condition, minutes, minutesPerSong }));
    requestAnimationFrame(() => result.current?.focus());
  }

  function changeOptions(change: () => void) {
    change();
    setPlan(undefined);
  }

  function mark(song: Song, strain: Strain) {
    try { setStrains(saveStrain(bookId, song.id, strain)); }
    catch { notify("이 브라우저에 저장할 수 없어요.", "error"); }
  }

  function swap(index: number) {
    if (!plan) return;
    const skipped = new Set(avoid).add(items[index].song.id);
    // 목이 안 좋을 때 나중에 '힘듦'으로 바꾼 곡은 편한 곡과 바꾼다.
    const base = condition === "tired" && items[index].strain === 3
      ? items.map((item, i) => i === index ? { ...item, strain: 2 as const } : item) : items;
    const next = swapSong(base, index, candidates, skipped);
    if (!next) { notify("바꿀 만한 다른 곡이 없어요.", "info"); return; }
    setAvoid(skipped);
    setPlan({ ...plan, items: next });
  }

  function remove(index: number) {
    if (!plan) return;
    setAvoid(new Set(avoid).add(items[index].song.id));
    setPlan({ ...plan, items: items.filter((_, i) => i !== index) });
  }

  async function save() {
    if (saving || !items.length) return;
    setSaving(true);
    let created: Playlist | undefined;
    try {
      const now = new Date();
      created = await playlistRepository.create(bookId, `${now.getMonth() + 1}월 ${now.getDate()}일 선곡표`);
      await playlistRepository.reorder(created.id, items.map(item => item.song.id));
      notify("플레이리스트로 저장했어요.", "success");
      onSaved(created);
    } catch {
      // 곡 없는 빈 플레이리스트를 남기지 않는다.
      if (created) await playlistRepository.remove(created.id).catch(() => undefined);
      notify("선곡표를 저장하지 못했어요. 잠시 후 다시 시도해 주세요.", "error");
    } finally {
      setSaving(false);
    }
  }

  return <div className="mt-3 rounded-2xl border border-violet-300/25 bg-gradient-to-br from-violet-500/15 to-transparent p-4 text-sm">
    <p id="setlist-condition" className="font-semibold">오늘 목 상태는 어때요?</p>
    <div className="mt-2 grid grid-cols-3 gap-2" role="group" aria-labelledby="setlist-condition">
      {conditions.map(([value, label]) => <button key={value} type="button" className={choice} aria-pressed={condition === value}
        onClick={() => changeOptions(() => setCondition(value))}>{label}</button>)}
    </div>
    <div className="mt-3 grid grid-cols-2 gap-2">
      <label className="text-xs text-[#d2c8e4]">노래할 시간
        <select className={`${field} mt-1`} value={minutes} onChange={e => changeOptions(() => setMinutes(Number(e.target.value)))}>
          {[30, 60, 90, 120, 180].map(value => <option key={value} value={value}>{value}분</option>)}
        </select>
      </label>
      <label className="text-xs text-[#d2c8e4]">한 곡에 (토크 포함)
        <select className={`${field} mt-1`} value={minutesPerSong} onChange={e => changeOptions(() => setMinutesPerSong(Number(e.target.value)))}>
          {[4, 5, 6, 8, 10].map(value => <option key={value} value={value}>{value}분</option>)}
        </select>
      </label>
    </div>
    <p className="mt-3 text-xs leading-relaxed text-[#d2c8e4]">
      편한 곡으로 시작하고, 힘든 곡은 사이를 띄워요. 최근 {REST_DAYS}일 안에 부른 곡은 되도록 빼요. 목 상태는 저장하지 않아요.
    </p>
    {(snapshot.failed || archiveFailed) && <p role="status" className="mt-2 text-xs text-amber-200">
      부른 기록을 다 불러오지 못해서 최근에 부른 곡이 들어갈 수 있어요.
    </p>}
    <button type="button" onClick={build} disabled={!candidates.length}
      className="mt-3 inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-xl bg-[#e2c7ff] px-4 font-semibold text-[#251536] hover:bg-[#eedcff] disabled:opacity-50">
      {plan ? <><RefreshCw className="size-4" aria-hidden="true" /> 다시 짜기</> : <><ListMusic className="size-4" aria-hidden="true" /> 선곡표 짜기</>}
    </button>

    {plan && <section className="mt-4 border-t border-white/10 pt-4" aria-labelledby="setlist-result">
      <h3 ref={result} id="setlist-result" tabIndex={-1} className="font-semibold outline-none">
        {items.length ? `${items.length}곡 · 약 ${items.length * minutesPerSong}분` : "조건에 맞는 곡이 없어요"}
      </h3>
      {plan.short && <p className="mt-1 text-xs leading-relaxed text-[#f9db9e]">
        {condition === "tired" && plan.skippedHard > 0
          ? "무리되지 않는 곡만 담았어요. 남는 시간은 토크로 채워 보세요."
          : `${plan.target}곡이 필요하지만 지금 고를 수 있는 곡이 적어요.`}
      </p>}
      {condition === "tired" && <p className="mt-1 text-xs leading-relaxed text-[#d2c8e4]">목이 아프다면 노래는 쉬는 편이 좋아요.</p>}
      {guessed > 0 && <p className="mt-1 text-xs leading-relaxed text-[#d2c8e4]">
        {guessed}곡은 난이도가 없어 ‘보통’으로 봤어요. 아래에서 고쳐 두면 다음부터 반영돼요. 이 브라우저에만 저장돼요.
      </p>}
      <ol className="mt-3 space-y-2">
        {items.map(({ song, strain, recent, requests }, index) => <li key={song.id} className="rounded-xl border border-white/10 bg-[#171321] p-3">
          <div className="flex items-start gap-3">
            <span className="w-5 shrink-0 pt-0.5 text-right text-xs tabular-nums text-[#c5b7d6]">{index + 1}</span>
            <div className="min-w-0 flex-1 [overflow-wrap:anywhere]">
              <p className="font-semibold text-white">{song.title}</p>
              <p className="text-xs text-[#d2c8e4]">{song.artist}{requests > 0 && ` · 신청 ${requests}건`}{recent && " · 최근에 부름"}</p>
            </div>
          </div>
          <div className="mt-2 flex flex-wrap items-center gap-2 pl-8">
            <select aria-label={`${song.title} 목 부담`} value={strain} onChange={e => mark(song, Number(e.target.value) as Strain)}
              className={`min-h-10 rounded-lg border border-white/15 bg-[#13101d] px-2 text-xs ${strain === 3 ? "text-[#ffc9b8]" : strain === 1 ? "text-emerald-200" : "text-[#f5edf9]"}`}>
              {strainLabels.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
            </select>
            <button type="button" onClick={() => swap(index)} aria-label={`${song.title} 다른 곡으로 바꾸기`}
              className="inline-flex min-h-10 items-center gap-1 rounded-lg border border-white/15 px-2.5 text-xs hover:bg-white/5"><Shuffle className="size-3.5" aria-hidden="true" /> 바꾸기</button>
            <button type="button" onClick={() => remove(index)} aria-label={`${song.title} 빼기`}
              className="inline-flex min-h-10 items-center gap-1 rounded-lg px-2 text-xs text-[#cec2dd] hover:bg-white/5"><X className="size-3.5" aria-hidden="true" /> 빼기</button>
          </div>
        </li>)}
      </ol>
      {items.length > 0 && <>
        <button type="button" disabled={saving} onClick={() => void save()}
          className="mt-3 min-h-11 w-full rounded-xl bg-[#ffda87] px-4 font-semibold text-[#261b12] disabled:opacity-50">
          {saving ? "저장하는 중…" : "플레이리스트로 저장"}
        </button>
        <p className="mt-2 text-xs leading-relaxed text-[#d2c8e4]">저장한 플레이리스트는 노래책을 방문한 사람도 볼 수 있어요.</p>
      </>}
    </section>}
  </div>;
}
