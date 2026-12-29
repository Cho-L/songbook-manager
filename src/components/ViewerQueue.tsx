import { AudioLines, Clock3, ListMusic, RefreshCw } from "lucide-react";
import { STAGE_THEMES, isStageBackdrop, type BookDesign } from "../types/bookDesign";
import type { PublicQueue } from "../utils/songRequest";
import { cleanQueueDesign, queuePalette } from "../utils/queueDesign";
import { getBookAppearance } from "../utils/bookAppearance";
import "./ViewerQueue.css";

export function ViewerQueue({ design, queue, error, refresh }: {
  design: BookDesign; queue: PublicQueue | null; error?: boolean; refresh?: () => void;
}) {
  const current = queue?.queue.find(item => item.status === "playing");
  const waiting = queue?.queue.filter(item => item.status === "approved") ?? [];
  const q = cleanQueueDesign(design.brand.queue);
  const look = STAGE_THEMES.find(t => t.look.backdrop === q.theme)?.look;
  const book = look ? {...design,...look} : design;
  const avatar = q.avatar && design.brand.avatar;
  const art = isStageBackdrop(book.backdrop) ? `url("/stage/${book.backdrop}.svg")` : undefined;
  const palette = queuePalette(book,q);
  return <aside className={`queue-board qb-${q.layout} qb-${q.size}`} aria-label="공개 신청곡 대기열"
    style={{...palette, backgroundColor:book.backgroundColor, color:palette["--book-chrome-text"],
      fontFamily:getBookAppearance(book).fontFamily}}>
    <div className="qb-now" style={{backgroundImage:art}}>
      <div className="qb-head">
        <h2><AudioLines size={17}/>현재 곡</h2>
        {refresh && !error && <button type="button" aria-label="대기열 새로고침" onClick={refresh}><RefreshCw size={16}/></button>}
      </div>
      <div className="qb-track">
        {avatar ? <img src={avatar} alt=""/> : <div aria-hidden className={`viewer-record ${current && q.motion ? "qb-spin" : ""}`}/>}
        <div><strong>{current?.title ?? (queue ? "재생 중인 곡이 없어요" : error ? "조회 실패" : "확인 중…")}</strong>
          {current && q.artist && <small>{current.artist}</small>}</div>
      </div>
    </div>
    {error && <p role="alert">{queue ? "마지막으로 확인한 대기열이에요." : "대기열을 확인할 수 없어요."}</p>}
    <div className="qb-head qb-count">
      <h2><ListMusic size={17}/>재생 대기 {waiting.length}곡</h2>
      {queue && <small><Clock3 size={13}/>확인 대기 {queue.pendingCount}곡</small>}
    </div>
    {queue && !waiting.length && !error && <p data-testid="queue-empty">다음 곡이 아직 없어요.</p>}
    <ol data-testid="public-queue">
      {waiting.map((song,i) => <li key={i}>
        {q.numbers && <b>{String(i+1).padStart(2,"0")}</b>}
        <div><strong>{song.title}</strong>{q.artist && <small>{song.artist}</small>}</div>
        {!i && <em>다음 곡</em>}
      </li>)}
    </ol>
  </aside>;
}
