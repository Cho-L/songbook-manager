import { memo, useMemo, useRef, useState, useLayoutEffect } from "react";
import { ChevronLeft, ChevronRight, Search } from "lucide-react";
import { useImeSafeInput } from "../../hooks/useImeSafeInput";
import { filterOrder, ORDER_SIZE, type concertOrder } from "../../utils/concertOrder";

type Props = {
  rows: ReturnType<typeof concertOrder>;
  index: number;
  pending: boolean;
  requested: boolean;
  scheduled: boolean;
  jump: (index: number) => void;
};

export const ConcertOrder = memo(function ConcertOrder({rows, index, pending, requested, scheduled, jump}: Props) {
  const [query, setQuery] = useState("");
  const [manualPage, setPage] = useState<number | null>(null);
  const search = useImeSafeInput(query, text => { setQuery(text); setPage(null); });
  const matches = useMemo(() => filterOrder(rows, query), [rows, query]);
  const currentPage = Math.max(0, Math.floor(rows.findIndex(row => row.index === index) / ORDER_SIZE));
  const pages = Math.max(1, Math.ceil(matches.length / ORDER_SIZE));
  const page = Math.min(pages - 1, manualPage ?? (query.trim() ? 0 : currentPage));
  const list = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const box = list.current;
    if (!box) return;
    function reveal() {
      if (!box?.clientHeight) return;
      const current = box.querySelector<HTMLElement>('[aria-current]');
      box.scrollTop = !query && current ? current.offsetTop - box.clientHeight / 3 : 0;
    }
    reveal();
    // The order list can be mounted while collapsed or in lyrics focus mode.
    const observer = new ResizeObserver(reveal);
    observer.observe(box);
    return () => observer.disconnect();
  }, [index, page, query, requested]);

  return <section className="stage-order" aria-label="공연 순서">
    <h2 className="concert-order-title">공연 순서 <span>총 {rows.length}곡</span></h2>
    {rows.length > 8 && <div className="order-search">
      <Search size={16} aria-hidden/>
      <input type="search" placeholder="제목, 가수, 순번 #12" aria-label="공연 순서 검색" value={search.value} {...search.inputProps}/>
      <button type="button" onClick={() => {
        search.clear(); setPage(null);
        const box = list.current;
        const current = box?.querySelector<HTMLElement>('[aria-current]');
        if (box && current) box.scrollTop = current.offsetTop - box.clientHeight / 3;
      }}>현재 곡</button>
    </div>}
    {scheduled && <p className="mb-2 text-sm">다른 곡을 선택하면 신청곡 예약이 취소돼요.</p>}
    <div ref={list} className="order-list">
      {matches.slice(page * ORDER_SIZE, (page + 1) * ORDER_SIZE).map(({song, index:i}) => {
        const active = i === index && !requested;
        const cue = active ? "현재" : i === index + 1 ? (requested || scheduled ? "복귀" : "다음") : null;
        return <button key={i} type="button" aria-current={active || undefined} disabled={pending || requested || query !== search.value}
          title={song.title+" · "+song.artist} onClick={() => jump(i)}>
          <span className="mr-3 tabular-nums">{String(i+1).padStart(2,"0")}</span>
          {cue && <span className="concert-order-cue">{cue}</span>}
          <span className="truncate">{song.title}</span>
          <span className="ml-auto max-w-[40%] truncate pl-3 text-xs">{song.artist}</span>
        </button>;
      })}
      {!matches.length && <p role="status" className="py-4 text-center text-sm">검색 결과가 없어요.</p>}
    </div>
    {pages > 1 && <div className="order-pages">
      <button type="button" disabled={!page} aria-label="이전 목록" onClick={() => setPage(page-1)}><ChevronLeft size={18}/></button>
      <span aria-live="polite">{page+1} / {pages} 페이지</span>
      <button type="button" disabled={page+1 >= pages} aria-label="다음 목록" onClick={() => setPage(page+1)}><ChevronRight size={18}/></button>
    </div>}
  </section>;
});
