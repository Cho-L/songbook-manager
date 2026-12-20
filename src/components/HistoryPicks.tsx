import { useDirectPlays } from "../hooks/useDirectPlays";
import { directRows } from "../utils/directPerformances";
import { useEffect, useMemo, useState } from "react";
import { Shuffle, Sparkles } from "lucide-react";
import { getAdminRequestRepository } from "../services/songRequestRepository";
import type { Song } from "../types/song";
import { historyPicks, shuffleSongs, type PickMode } from "../utils/historyPicks";
import { checkSong } from "../utils/playlistPrep";
import { STATS_LIMIT, type StatRow } from "../utils/requestStats";

const modes = [["popular","신청 인기순"],["familiar","자주 부른 곡"],["rediscover","오랜만에"],["random","랜덤"]] as const;

export function HistoryPicks({ bookId, songs, choose }: {
  bookId: string; songs: Song[]; choose: (id: string) => void;
}) {
  const plays = useDirectPlays(bookId);
  const [snapshot, setSnapshot] = useState<{ rows: StatRow[]; time: number; failed: boolean }>();
  const [mode, setMode] = useState<PickMode>("popular");
  const [index, setIndex] = useState(0);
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
  }, [bookId]);
  const picks = useMemo(() => {
    if (!snapshot) return [];
    const byId = new Map(songs.map(song => [song.id, song]));
    const shuffled = order.flatMap(id => byId.get(id) ?? []);
    const rows = [...snapshot.rows.slice(0, STATS_LIMIT), ...directRows(plays, songs, bookId)];
    return historyPicks(shuffled, bookId, rows, Math.max(snapshot.time,plays.at(-1)?.time ?? 0), mode);
  }, [bookId, songs, order, snapshot, mode, plays]);
  if (!snapshot) return <p role="status" className="py-3 text-sm">신청 기록을 확인하고 있어요…</p>;
  const pick = picks[index % picks.length];
  if (!pick) return <p className="py-3 text-sm">지금 재생 중인 곡 외에 추천할 곡이 없어요.</p>;
  const { song, requests, completed, days } = pick;
  const prep = checkSong(song);
  const fallback = snapshot.failed || (mode === "popular" && !requests) || (mode === "familiar" && !completed);
  return <div className="mt-3 rounded-xl border border-violet-300/25 bg-gradient-to-br from-violet-500/15 to-transparent p-4 text-sm">
    <div className="flex flex-wrap gap-1.5" role="group" aria-label="선곡 기준">
      {modes.map(([value, label]) => <button type="button" key={value} aria-pressed={mode === value}
        className="rounded-full border border-white/15 px-3 py-2 text-xs aria-pressed:bg-[#e9d7ff] aria-pressed:text-[#261238]"
        onClick={() => { setMode(value); setIndex(0); }}>{label}</button>)}
    </div>
    <div aria-live="polite" className="my-4">
      <p className="flex items-center gap-1 text-xs text-[#dfc5ff]"><Sparkles size={14}/>
        {snapshot.failed ? "신청 기록 조회 실패 · 이 브라우저의 기록만 참고해요" : fallback ? "해당 기록이 없어 랜덤 추천" :
          mode === "rediscover" && days === null ? "기간 내 완료 기록이 없는 곡" :
          mode === "random" ? "노래책에서 랜덤 추천" : "최근 기록을 참고했어요"}
      </p>
      <h3 className="mt-1 break-words text-xl font-bold">{song.title}</h3>
      <p className="break-words text-[#d2c8e4]">{song.artist}</p>
      {!snapshot.failed && <p className="mt-2">시청자 신청 {requests}건 · 완료 {completed}건{days !== null && (days ? ` · 마지막 완료 ${days}일 전` : " · 24시간 내 완료")}</p>}
      <p className="mt-1 text-xs text-[#f9db9e]">{prep.issues.join(" · ") || "MR과 가사 싱크 준비 완료"}</p>
    </div>
    <div className="flex flex-wrap items-center gap-3">
      <button type="button" className="rounded-lg bg-[#ffda87] px-4 py-2 font-semibold text-[#261b12]" onClick={() => choose(song.id)}>이 곡으로 준비</button>
      {picks.length > 1 && <button type="button" className="inline-flex items-center gap-1 py-2" onClick={() => setIndex(i => i+1)}><Shuffle size={15}/>다른 곡 보기</button>}
    </div>
    {!snapshot.failed && <p className="mt-3 text-xs leading-relaxed text-[#c5b7d6]">최근 30일 · 이 브라우저의 직접 공연과 신청 기록{snapshot.rows.length > STATS_LIMIT && " · 최신 500건 한정"} · 신청은 승인·재생·완료만 집계해요. 6시간 내 완료곡은 뒤에 보여줘요.</p>}
  </div>;
}
