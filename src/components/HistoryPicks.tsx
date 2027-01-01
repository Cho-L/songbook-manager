import { useArchive } from "../hooks/useDirectPlays";
import { directRows } from "../utils/directPerformances";
import { useEffect, useMemo, useState } from "react";
import { Shuffle, Sparkles } from "lucide-react";
import { getAdminRequestRepository } from "../services/songRequestRepository";
import type { Song } from "../types/song";
import { historyPicks, smartPicks, shuffleSongs, type PickMode } from "../utils/historyPicks";
import { pickPage, SMART_PAGE_SIZE } from "../utils/readyPicks";
import type { preflight } from "../utils/preflight";
import { STATS_LIMIT, type StatRow } from "../utils/requestStats";

const modes = [["smart","추천 3곡"],["popular","신청 인기순"],["familiar","자주 부른 곡"],["rediscover","오랜만에"],["random","랜덤"]] as const;

export function HistoryPicks({ bookId, songs, choose, inspect, preview }: {
  inspect: (song: Song) => ReturnType<typeof preflight>;
  preview: boolean;
  bookId: string; songs: Song[]; choose: (id: string) => void;
}) {
  const { plays, failed: archiveFailed, loading } = useArchive(bookId);
  const [snapshot, setSnapshot] = useState<{ rows: StatRow[]; time: number; failed: boolean }>();
  const [mode, setMode] = useState<PickMode | "smart">("smart");
  const [index, setIndex] = useState(0);
  const [refresh, setRefresh] = useState(0);
  const [order] = useState(() => shuffleSongs(songs).map(song => song.id));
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
  }, [bookId, refresh]);
  const picks = useMemo(() => {
    if (!snapshot) return [];
    const byId = new Map(songs.map(song => [song.id, song]));
    const shuffled = order.flatMap(id => byId.get(id) ?? []);
    const rows = [...snapshot.rows.slice(0, STATS_LIMIT), ...directRows(plays, songs, bookId)];
    const now = Math.max(snapshot.time,plays.at(-1)?.time ?? 0);
    if (mode === "smart") return smartPicks(shuffled, bookId, rows, now);
    return historyPicks(shuffled, bookId, rows, now, mode).map(p => ({
      ...p, reason: mode === "random" || (mode === "popular" && !p.requests) || (mode === "familiar" && !p.completed)
        ? "노래책에서 랜덤 추천" : mode === "rediscover" && p.days === null ? "최근 완료 기록 없음" : "최근 기록 기준",
    }));
  }, [bookId, songs, order, snapshot, mode, plays]);
  if (!snapshot) return <p role="status" className="py-3 text-sm">신청 기록을 확인하고 있어요…</p>;
  const smart = mode === "smart";
  const size = smart ? SMART_PAGE_SIZE : 1;
  const pages = Math.ceil(picks.length / size);
  const page = pages ? index % pages : 0;
  const limited = snapshot.rows.length > STATS_LIMIT;
  const partial = snapshot.failed || archiveFailed || limited;
  return <div className="mt-3 rounded-2xl border border-violet-300/25 bg-gradient-to-br from-violet-500/15 to-transparent p-4 text-sm">
    <div className="flex flex-wrap gap-1.5" role="group" aria-label="선곡 기준">
      {modes.map(([value, label]) => <button type="button" key={value} aria-pressed={mode === value}
        className="rounded-full border border-white/15 px-3 py-2 text-xs aria-pressed:bg-[#e9d7ff] aria-pressed:text-[#261238]"
        onClick={() => { setMode(value); setIndex(0); }}>{label}</button>)}
    </div>
    <p className="mt-3 text-xs leading-relaxed break-keep text-[#d2c8e4]">
      최근 30일 · {smart ? "대기·재생 중인 곡과 오늘(한국 시간) 또는 최근 6시간 내 완료한 곡은 제외해요." : "최근 6시간 내 완료한 곡은 뒤에 보여줘요."}
      {limited && " 신청은 최신 500건만 반영해요."}
    </p>
    <p className="mt-2 text-xs leading-relaxed break-keep text-violet-200">
      {smart && "최대 12곡씩 점검해 반주·싱크·자막이 준비된 곡부터 보여줘요. "}
      {preview && "미리보기 자막 설정 기준이에요. "}
      MR 재생은 리허설에서 확인하세요.
    </p>
    {partial && <p className="mt-2 text-xs text-amber-200" role="status">
      {snapshot.failed && "신청 기록을 불러오지 못했어요. "}{archiveFailed && "계정 공연 기록을 불러오지 못했어요. "}
      일부 대기곡이나 완료곡이 포함될 수 있어요.
    </p>}
    <div aria-live="polite" className="my-3 space-y-2">
      {loading ? <p>계정 공연 기록을 확인하고 있어요…</p> : !pages ?
        <p>{smart ? "조건에 맞는 곡이 없어요. 다른 선곡 기준을 선택해 보세요." : "지금 추천할 곡이 없어요."}</p> :
        pickPage(picks, page, smart, inspect).map(({song, reason, requests, completed, days, status}) => {
          return <div key={song.id} className="flex flex-wrap items-center gap-3 rounded-xl border border-white/10 bg-[#171321] p-3">
            <div className="min-w-0 flex-1">
              <p className="flex items-center gap-1 text-xs text-[#dfc5ff]"><Sparkles size={14}/>{reason}</p>
              <h3 className="mt-1 break-words text-base font-bold text-white">{song.title}</h3>
              <p className="break-words text-[#d2c8e4]">{song.artist}</p>
              {!smart && <p className="mt-1 text-xs">{!snapshot.failed && `시청자 신청 ${requests}건 · `}완료 {completed}건{days !== null && (days ? ` · 마지막 완료 ${days}일 전` : " · 24시간 내 완료")}</p>}
              <p className={`mt-1 break-keep text-xs leading-relaxed ${status.rank ? "text-[#f9db9e]" : "text-emerald-200"}`}>{status.labels.join(" · ")}</p>
            </div>
            <button type="button" aria-label={`${song.title} · ${song.artist} 이 곡으로 준비`}
              className="rounded-lg bg-[#ffda87] px-3 py-3 text-xs font-semibold text-[#261b12]" onClick={() => choose(song.id)}>이 곡으로 준비</button>
          </div>;
        })}
    </div>
    <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
      <button type="button" className="py-2 text-violet-200 underline underline-offset-4"
        onClick={() => { setSnapshot(undefined); setRefresh(n => n + 1); setIndex(0); }}>신청 기록 새로고침</button>
      {!loading && pages > 1 && <button type="button" className="inline-flex items-center gap-1 py-2" onClick={() => setIndex(i => i+1)}>
        <Shuffle size={15}/>{page + 1 === pages ? "처음부터 보기" : "다른 곡 보기"} · {page+1}/{pages}</button>}
    </div>
  </div>;
}
