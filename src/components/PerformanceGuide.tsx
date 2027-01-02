import { useDirectPlays } from "../hooks/useDirectPlays";
import { useState } from "react";
import { ArrowDown, Copy, ListMusic } from "lucide-react";
import { performanceGuide, type Tempo } from "../utils/performanceGuide";
import { notify } from "./ui/feedback";

const tempos = [["queue", "대기순"], ["popular", "신청 인기순"], ["familiar", "자주 부른 곡"], ["slow", "잔잔하게"], ["fast", "신나게"]] as const;

export function PerformanceGuide({ rows, bookId, now, getPrep }: {
  rows: Parameters<typeof performanceGuide>[0];
  bookId: string;
  now: number;
  getPrep: Parameters<typeof performanceGuide>[4];
}) {
  const [tempo, setTempo] = useState<Tempo>("queue");
  const direct = useDirectPlays(bookId);
  const { pick, setlist, waiting } = performanceGuide(rows, bookId, now, tempo, getPrep, direct);
  if (!waiting && !setlist.length) return null;
  const scope = "최근 6시간 · 신청 완료와 직접 공연" + (rows.length >= 500 ? " · 불러온 500건 한정" : "");
  async function copy() {
    try {
      await navigator.clipboard.writeText(["신청곡 세트리스트", scope, ...setlist].join("\n"));
      notify("세트리스트를 복사했어요.");
    } catch {
      notify("아래 곡 목록을 직접 선택해 복사해 주세요.", "error");
    }
  }
  return (
    <section className="desk-column min-w-0" aria-label="방송 진행 도우미">
      {waiting > 0 && <details className="desk-picks">
        <summary className="cursor-pointer font-semibold"><ListMusic size={18} className="mx-2 inline"/>다음 곡 추천</summary>
        <div className="flex flex-wrap gap-1.5" role="group" aria-label="추천 기준">
          {tempos.map(([value, label]) => (
            <button key={value} type="button" aria-pressed={tempo === value} onClick={() => setTempo(value)}
              className="rounded-full border border-[var(--desk-line)] px-3 py-2 text-xs">{label}</button>
          ))}
        </div>
        {pick ? <div className="mt-4 rounded-xl border border-[var(--desk-line)] bg-[var(--desk-panel)] p-4">
          <p className="text-xs">대기 {pick.order}번째 · 반주·가사 싱크 점검 통과{pick.bpm ? ` · ${pick.bpm} BPM` : ""}</p>
          <h3 className="mt-2 break-words text-xl font-bold" data-testid="guide-pick">{pick.title}</h3>
          <p className="break-words text-sm text-[var(--book-chrome-muted)]">{pick.artist}</p>
          {(tempo === "popular" || tempo === "familiar") && <p className="mt-2 text-sm">
            최근 30일 기준 · {tempo === "popular" ? "승인된 시청자 신청" : "공연 완료"} {pick.score}건
            {!pick.score && " · 기록이 없어 대기 순서로 골랐어요."}
          </p>}
          {pick.hinted && <p className="mt-2 text-sm">BPM이 없어 장르와 태그를 참고했어요.</p>}
          {pick.repeat && <p className="mt-2 text-sm">준비된 곡을 모두 최근 6시간 안에 불렀어요. 앙코르로 추천해요.</p>}
          {!pick.matches && <p className="mt-2 text-sm">조건에 맞는 BPM이나 장르·태그가 없어 대기 순서로 골랐어요.</p>}
          <button type="button" className="desk-primary mt-3 inline-flex items-center gap-2 rounded-lg px-3 py-2 text-sm"
            onClick={() => {
              const row = document.getElementById("queue-item-" + pick.id);
              row?.scrollIntoView({block: "center"});
              row?.focus({preventScroll: true});
            }}><ArrowDown size={15}/>대기열에서 보기</button>
        </div> : <p className="mt-3 text-sm">현재 곡을 제외하고 준비가 끝난 대기곡이 없어요.</p>}
        <p className="mt-3 text-xs leading-relaxed text-[var(--book-chrome-muted)]">
          최근 6시간 내 완료한 곡은 후순위예요.{rows.length >= 500 && " 불러온 500건 기준이에요."} {tempo === "slow" ? "90 BPM 이하 우선. " : tempo === "fast" ? "120 BPM 이상 우선. " : ""}
          대기 순서와 재생은 그대로 유지돼요.
        </p>
      </details>}
      {setlist.length > 0 && <details className={waiting ? "mt-4 border-t border-[var(--desk-line)] pt-3" : ""}>
        <summary className="cursor-pointer text-sm font-semibold">완료곡 세트리스트 · {setlist.length}곡</summary>
        <p className="mt-2 text-xs text-[var(--book-chrome-muted)]">{scope}</p>
        <ol className="my-3 max-h-60 overflow-auto text-sm">{setlist.map((line,i) => <li key={i} className="break-words py-1">{line}</li>)}</ol>
        <button type="button" onClick={copy} className="inline-flex items-center gap-2 text-sm"><Copy size={15}/>곡 목록 복사</button>
      </details>}
    </section>
  );
}
