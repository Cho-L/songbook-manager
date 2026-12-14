import { useEffect, useMemo, useRef, useState } from "react";
import { AudioLines, ChevronDown, ChevronUp, Search, X } from "lucide-react";
import { parseLyrics } from "../../utils/lyrics";
import { LinkifiedText } from "./LinkifiedText";
import "./LyricReader.css";

const normalize = (text: string) => text.normalize("NFC").toLowerCase().replace(/\s/g, "");

export function LyricReader({ lyrics }: { lyrics?: string }) {
  const lines = useMemo(() => parseLyrics(lyrics), [lyrics]);
  const [pron, setPron] = useState(true);
  const [trans, setTrans] = useState(true);
  const [large, setLarge] = useState(false);
  const [query, setQuery] = useState("");
  const [position, setPosition] = useState(0);
  const body = useRef<HTMLDivElement>(null);
  const term = normalize(query);
  const hits = useMemo(() => term ? lines.flatMap((line, i) =>
    [line.text, pron && line.pron, trans && line.trans].some(value =>
      value && normalize(value).includes(term)) ? [i] : []
  ) : [], [lines, term, trans, pron]);
  const cursor = position < hits.length ? position : 0;
  const selected = hits[cursor];
  useEffect(() => {
    const box = body.current;
    const row = box?.querySelector<HTMLElement>('[aria-current="true"]');
    if (row && box) box.scrollTop = row.offsetTop - (box.clientHeight - row.offsetHeight) / 3;
  }, [selected, large, pron, trans]);

  if (!lines.some(line => line.text.trim())) {
    return <section className="lyric-sheet p-8 text-center"><AudioLines className="mx-auto mb-3"/>
      <h2 className="font-semibold">등록된 가사가 없어요</h2>
      <p className="mt-2 text-sm">가사가 없어도 노래 부르기를 열 수 있어요.</p>
    </section>;
  }

  function move(step: number) {
    if (hits.length) setPosition((cursor + step + hits.length) % hits.length);
  }

  return <section className="lyric-sheet" aria-label="가사 읽기">
    <div className="flex flex-wrap items-center gap-2">
      <h2 className="mr-auto flex items-center gap-2 text-lg font-semibold"><AudioLines size={20}/>가사</h2>
      {lines.some(l => l.pron) && <button aria-pressed={pron} onClick={() => { setPron(!pron); setPosition(0); }}>발음</button>}
      {lines.some(l => l.trans) && <button aria-pressed={trans} onClick={() => { setTrans(!trans); setPosition(0); }}>번역</button>}
      <button aria-pressed={large} onClick={() => setLarge(!large)}>큰 글씨</button>
    </div>
    <div className="sheet-search">
      <Search size={17} aria-hidden/>
      <input type="search" aria-label="표시된 가사에서 찾기" placeholder="표시된 가사에서 찾기" value={query}
        onChange={e => { setQuery(e.target.value); setPosition(0); }}
        onKeyDown={e => {
          if (e.nativeEvent.isComposing) return;
          if (e.key === "Enter") { e.preventDefault(); move(e.shiftKey ? -1 : 1); }
          if (e.key === "Escape") setQuery("");
        }}/>
      <span role="status">{term && (hits.length ? (cursor + 1) + " / " + hits.length : "결과 없음")}</span>
      {term && <>
        <button aria-label="이전 구절" disabled={hits.length < 2} onClick={() => move(-1)}><ChevronUp size={17}/></button>
        <button aria-label="다음 구절" disabled={hits.length < 2} onClick={() => move(1)}><ChevronDown size={17}/></button>
        <button aria-label="검색 지우기" onClick={() => setQuery("")}><X size={16}/></button>
      </>}
    </div>
    <div ref={body} tabIndex={0} role="region" aria-label="가사 본문" className="sheet-body" style={{ fontSize: large ? "1.45rem" : "1.125rem" }}>
      {lines.map((line,i) => !line.text.trim() ? <div key={i} className="h-5"/> :
        <div key={i} aria-current={selected === i || undefined} className="sheet-row">
          {line.time !== null && <span className="sheet-time">{Math.floor(line.time/60)}:{String(Math.floor(line.time%60)).padStart(2,"0")}</span>}
          <div className="min-w-0">
            <p className="font-semibold"><LinkifiedText text={line.text}/></p>
            {pron && line.pron && <p className="sheet-pron" data-testid="detail-pron">{line.pron}</p>}
            {trans && line.trans && <p className="sheet-trans">{line.trans}</p>}
          </div>
        </div>)}
    </div>
  </section>;
}
