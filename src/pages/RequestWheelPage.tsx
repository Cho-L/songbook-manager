import { useEffect, useRef, useState } from "react";
import { ReservationBar } from "../components/NextRequest";
import { useNextRequest, type NextAction } from "../hooks/useNextRequest";
import { supabase } from "../services/supabaseClient";
import { wheelRequest } from "../utils/nextRequest";
import { useParams } from "react-router-dom";
import { Disc3, RefreshCw, Sparkles } from "lucide-react";
import { getPublicRequestClient } from "../services/songRequestRepository";
import { drawIndex, landingAngle, wheelSongs, type WheelSong } from "../utils/requestWheel";
import "./RequestWheelPage.css";

const colors = ["#553397","#234784","#9b326d","#205965","#6e3a89","#883e37"];
const client = getPublicRequestClient();

function Disc({ songs, selected, reduced }: {songs:WheelSong[]; selected:number | null; reduced:boolean}) {
  const count = songs.length;
  const step = 360 / Math.max(1,count);
  const segments = songs.map((_,i) => {
    const color = i === count - 1 && i && i % colors.length === 0 ? colors[2] : colors[i % colors.length];
    return color + " " + i*step + "deg " + (i+1)*step + "deg";
  });
  return <div className="wheel-rim" aria-hidden>
    <div className="wheel-clip"><div className="wheel-disc" style={{
      backgroundImage: count > 1 ? "conic-gradient(" + segments.join(",") + ")" : undefined,
      transform: selected === null ? "none" : `rotate(${landingAngle(selected,count)}deg)`,
      transition: selected === null || reduced ? "none" : "transform 3.8s cubic-bezier(.15,.68,.12,1)",
    }}>
      {count <= 40 && songs.map((song,i) => <div key={song.key} className="wheel-spoke"
        style={{transform:`rotate(${(i+.5)*step}deg)`}}>
        <b style={{fontSize:count > 30 ? "2.4cqw" : undefined}}>{String(i+1).padStart(2,"0")}</b>
        {count <= 10 && <span>{song.title}</span>}
      </div>)}
    </div></div>
    <div className="wheel-hub"><Disc3 size="60%"/></div>
  </div>;
}

export function Wheel({ book, embedded = false, nextAction }: { book:string; embedded?:boolean; nextAction?:NextAction }) {
  const standalone = useNextRequest(book);
  const actionState = nextAction ?? standalone;
  const [snapshot, setSnapshot] = useState<{ id:string; song_id:string|null }[]>([]);
  const Container = embedded ? "section" : "main";
  const [songs,setSongs] = useState<WheelSong[]>([]);
  const [drawn,setDrawn] = useState<WheelSong[]>([]);
  const [phase,setPhase] = useState<"loading"|"ready"|"spinning"|"winner"|"error">("loading");
  const [message,setMessage] = useState("");
  const [selected,setSelected] = useState<number|null>(null);
  const [reduced,setReduced] = useState(false);
  const pending = useRef<AbortController | null>(null);
  const timer = useRef<number | undefined>(undefined);

  useEffect(() => {
    const controller = new AbortController();
    client.getQueue(book,AbortSignal.any([controller.signal,AbortSignal.timeout(10000)])).then(data => {
      if (controller.signal.aborted) return;
      setSongs(wheelSongs(data.queue,[]));
      setPhase("ready");
    }).catch(() => { if (!controller.signal.aborted) setPhase("error"); });
    return () => {
      controller.abort();
      pending.current?.abort();
      window.clearTimeout(timer.current);
    };
  },[book]);

  async function check(action:"spin"|"refresh"|"reset") {
    if (pending.current || phase === "spinning" || phase === "loading") return;
    const controller = new AbortController();
    pending.current = controller;
    setPhase("loading");
    setMessage("");
    setSelected(null);
    try {
      const data = await client.getQueue(book,AbortSignal.any([controller.signal,AbortSignal.timeout(10000)]));
      if (controller.signal.aborted) return;
      const fresh = wheelSongs(data.queue,action === "reset" ? [] : drawn.map(s => s.key));
      if (action === "reset") setDrawn([]);
      setSongs(fresh);
      if (action !== "spin" || !fresh.length || JSON.stringify(fresh) !== JSON.stringify(songs)) {
        if (action === "spin") setMessage("후보가 바뀌었어요. 목록을 확인하고 다시 돌려 주세요.");
        setPhase("ready");
        return;
      }
      // Resolve only the owner's waiting IDs, never requesters. A failed lookup must not prevent the draw.
      setSnapshot([]);
      if (supabase) {
        const { data } = await supabase.from("song_requests").select("id,song_id")
          .eq("book_id",book).eq("status","approved")
          .order("position").order("requested_at").order("id")
          .abortSignal(AbortSignal.any([controller.signal, AbortSignal.timeout(4000)]));
        if (controller.signal.aborted) return;
        if (data) setSnapshot(data);
      }
      const index = drawIndex(fresh.length);
      const instant = window.matchMedia("(prefers-reduced-motion: reduce)").matches || fresh.length === 1;
      setReduced(instant);
      setSelected(index);
      setPhase("spinning");
      timer.current = window.setTimeout(() => {
        setDrawn(list => [fresh[index],...list]);
        setPhase("winner");
      }, instant ? 0 : 3850);
    } catch {
      if (!controller.signal.aborted) setPhase("error");
    } finally { pending.current = null; }
  }

  const winner = phase === "winner" && selected !== null ? songs[selected] : null;
  const request = winner && wheelRequest(snapshot, winner.key);
  const busy = phase === "loading" || phase === "spinning" || actionState.saving;
  return <Container className="wheel-stage" aria-label="신청곡 룰렛">
    <div className="wheel-wrap">
      {!embedded && <header><h1><Disc3/> 신청곡 룰렛</h1><span>SONGBOOK　/　ON STAGE</span></header>}
      {!embedded && <ReservationBar action={actionState} />}
      <div className="wheel-grid">
        <Disc songs={songs} selected={selected} reduced={reduced}/>
        <section className="wheel-panel">
          <div role="status" aria-live="polite">
            <small>{winner ? `★　오늘의 당첨곡　#${String((selected ?? 0)+1).padStart(2,"0")}` : "재생 대기 · " + songs.length + "곡"}</small>
            <h2>{winner ? winner.title : phase === "error" ? "목록을 불러올 수 없어요" : phase === "loading" ?
              "대기열 확인 중…" : phase === "spinning" ? "어떤 곡이 나올까요?" :
              songs.length ? "다음에 부를 곡은?" : "추첨할 곡이 없어요"}</h2>
            {winner && <strong>{winner.artist}</strong>}
            {message && <p>{message}</p>}
          </div>
          {!winner && phase !== "error" && songs.length > 0 && <ol aria-label="추첨 후보">
            {songs.map((song,i) => <li key={song.key}><b>{String(i+1).padStart(2,"0")}</b>
              <div>{song.title}<span>{song.artist}</span></div></li>)}
          </ol>}
          {winner && supabase && (request ? (
            <button type="button" className="next-pick" disabled={busy || actionState.receipt?.order[0] === request}
              onClick={() => void actionState.reserve({ request, ids:snapshot.map(r=>r.id), title:winner.title })}>
              다음 곡으로 예약
            </button>
          ) : <p>대기 중인 신청을 하나로 확인할 수 없어요. 대기열을 확인해 주세요.</p>)}
          <div className="wheel-actions">
            {phase !== "error" && songs.length > 0 && <button disabled={busy}
              onClick={() => void check(winner ? "refresh" : "spin")}><Sparkles size={18}/>
              {winner ? "다음 추첨 준비" : phase === "spinning" ? "추첨 중…" : songs.length === 1 ? "한 곡 확정" : "룰렛 돌리기"}</button>}
            {!winner && <button disabled={busy} onClick={()=>void check("refresh")}><RefreshCw size={16}/>목록 갱신</button>}
            {drawn.length > 0 && <button disabled={busy} onClick={()=>void check("reset")}>당첨 제외 초기화</button>}
          </div>
          <p>재생 대기곡마다 한 칸씩 배정해요. 당첨곡은 이 탭에서만 제외되며 새로고침하면 초기화돼요. 예약하면 재생 대기 맨 앞으로 이동해요. 현재 곡은 계속 재생돼요.</p>
        </section>
      </div>
      {drawn.length > 0 && <footer><b>당첨 기록 · {drawn.length}곡</b>{drawn.map(s=><span key={s.key}>{s.title} · {s.artist}</span>)}</footer>}
    </div>
  </Container>;
}

export function RequestWheelPage() {
  const {ownerId} = useParams();
  return ownerId ? <Wheel key={ownerId} book={ownerId}/> : null;
}
