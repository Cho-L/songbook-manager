import type { PollSnapshot, PublicPoll as Poll } from "../utils/publicPoll";
import { useCallback, useEffect, useRef, useState } from "react";
import { Link, useParams } from "react-router-dom";
import type { NextAction } from "../hooks/useNextRequest";
import { BarChart3 } from "lucide-react";
import { supabase } from "../services/supabaseClient";
import { isUuid, type SongRequest } from "../utils/songRequest";
import "./LivePoll.css";

type Reply = {poll:Poll|null; result:string};
type Mode = "banner"|"owner"|"viewer"|"obs";
const key = (book:string) => "songbook:live-poll:"+book;

function identity(book:string, id:string) {
  const stored = localStorage.getItem(key(book))?.split(":");
  if (stored?.[0] === id && isUuid(stored[1])) return stored[1];
  const token = crypto.randomUUID();
  localStorage.setItem(key(book),id+":"+token);
  return token;
}

async function request(book:string, signal:AbortSignal, ballot?:{id:string;choice:number;token:string}):Promise<Reply> {
  const response = await fetch("/api/live-poll?book="+encodeURIComponent(book), {
    signal:AbortSignal.any([signal,AbortSignal.timeout(10000)]), cache:"no-store",
    ...(ballot && {method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(ballot)}),
  });
  if (!response.ok) throw new Error("poll");
  const data = await response.json();
  if (data.poll !== null && (!isUuid(data.poll?.id) || !Array.isArray(data.poll.options))) throw new Error("poll");
  return data;
}

export function LivePoll({book,mode,snapshot,queue=[],nextAction,chatActive=false}:{
  book:string; mode:Mode; snapshot?:PollSnapshot; queue?:SongRequest[]; nextAction?:NextAction; chatActive?:boolean;
}) {
  const [poll,setPoll] = useState<Poll|null>();
  const [failed,setFailed] = useState(false);
  const [busy,setBusy] = useState(false);
  const [notice,setNotice] = useState("");
  const [selected,setSelected] = useState<string[]>([]);
  const [duration,setDuration] = useState(60);
  const [voted,setVoted] = useState("");
  const [time,setTime] = useState(0);
  const active = useRef<AbortController|null>(null);
  const lastAction = useRef(-1);
  const lastId = useRef<string|null>(null);
  const overlay = mode === "obs";
  const owner = mode === "owner";
  const obsUrl = location.origin+"/overlay/poll/"+encodeURIComponent(book);

  const sync = useCallback(async (input?: "start"|"close"|"clear"|number|PollSnapshot, id?:string, candidates?:string[], seconds?:number) => {
    const feed = typeof input === "object" ? input : undefined;
    const action = typeof input === "object" ? undefined : input;
    if (active.current && !action) return;
    active.current?.abort();
    const controller = new AbortController();
    active.current = controller;
    const signal = controller.signal;
    if (action) { lastAction.current = performance.now(); setBusy(true); setNotice(""); }
    try {
      let ballot;
      if (typeof action === "number" && id) {
        const token = navigator.locks ? await navigator.locks.request(key(book),()=>identity(book,id)) : identity(book,id);
        ballot = {id,choice:action,token};
      } else if (action) {
        if (!supabase) throw new Error("setup");
        const {error} = await supabase.rpc("manage_live_poll", {
          p_book:book,p_action:action,p_id:id ?? null,p_candidates:candidates ?? null,p_seconds:seconds ?? null,
        }).abortSignal(AbortSignal.any([signal,AbortSignal.timeout(10000)]));
        if (error) throw new Error("manage");
      }
      const data = feed ? {poll:feed.poll, result:"snapshot"} : await request(book,signal,ballot);
      if (signal.aborted) return;
      const next = data.poll;
      if ((next?.id ?? null) !== lastId.current) {
        setNotice("");
        lastId.current = next?.id ?? null;
        setSelected([]);
        if (mode === "viewer" && next) {
          try { setVoted(localStorage.getItem(key(book)+":voted") ?? ""); } catch { setVoted(""); }
        }
      }
      if (mode === "viewer" && next?.closed) {
        try {
          const stored = localStorage.getItem(key(book));
          if (stored?.startsWith(next.id+":")) localStorage.removeItem(key(book));
        } catch { /* Storage may be off. */ }
      }
      setPoll(next);
      const elapsed = feed ? Math.floor((performance.now() - feed.started) / 1000) : 0;
      setTime(Math.max(0, (next?.seconds ?? 0) - elapsed));
      setFailed(false);
      if (ballot) {
        if (data.result === "accepted" || data.result === "duplicate") {
          setVoted(ballot.id);
          try { localStorage.setItem(key(book)+":voted",ballot.id); } catch { /* Server still enforces uniqueness. */ }
          setNotice(data.result === "accepted" ? "한 표를 보냈어요." : "이미 참여한 투표예요.");
        } else setNotice(data.result === "limited" ? "잠시 후 다시 투표해 주세요." : "투표가 변경되었거나 마감됐어요.");
      }
    } catch {
      if (!signal.aborted) {
        setFailed(true);
        if (action) setNotice("처리 결과를 확인하지 못했어요. 연결과 브라우저 저장 설정을 확인해 주세요.");
      }
    } finally {
      if (active.current === controller) { if (action) lastAction.current = performance.now(); active.current = null; setBusy(false); }
    }
  },[book,mode]);

  const combined = snapshot?.book === book && (mode === "viewer" || mode === "banner");
  useEffect(() => {
    if (!combined || !snapshot || snapshot.started <= lastAction.current) return;
    const timer = setTimeout(() => {
      if (snapshot.started > lastAction.current) void sync(snapshot);
    }, 0);
    return () => clearTimeout(timer);
  }, [combined, snapshot, sync]);
  useEffect(() => () => { active.current?.abort(); active.current = null; }, [book, mode]);

  // Between 10s queue reads, refresh only the active vote to avoid doubling queue RPCs.
  useEffect(() => {
    if (!combined || mode !== "viewer" || !snapshot?.poll || snapshot.poll.closed) return;
    const timer = setTimeout(() => {
      if (!document.hidden) void sync();
    }, 5000);
    return () => clearTimeout(timer);
  }, [combined, mode, snapshot, sync]);

  const frequency = mode === "banner" ? 15000 : overlay ? 3000 : !owner && !poll ? 12000 : 5000;
  useEffect(()=>{
    if (combined) return;
    const check = () => { if (overlay || !document.hidden) void sync(); };
    const first = setTimeout(check,0);
    const interval = setInterval(check,frequency);
    document.addEventListener("visibilitychange",check);
    return ()=>{ clearTimeout(first); clearInterval(interval);
      document.removeEventListener("visibilitychange",check); };
  },[sync,overlay,frequency,combined]);
  useEffect(()=>{
    if (!poll || poll.closed) return;
    const timer = setInterval(()=>setTime(t=>Math.max(0,t-1)),1000);
    return ()=>clearInterval(timer);
  },[poll]);

  const card = useRef<HTMLElement>(null);
  const jumped = useRef(false);
  useEffect(() => {
    if (mode === "viewer" && poll && !jumped.current && location.hash === "#vote") {
      jumped.current = true;
      card.current?.focus();
      card.current?.scrollIntoView({block:"center"});
    }
  }, [mode, poll]);

  if (mode === "banner") {
    if (!poll || failed || poll.closed || time <= 0) return null;
    return <Link className="book-vote-link" to={`/books/${encodeURIComponent(book)}/request#vote`}>
      <BarChart3 size={19} aria-hidden/> 다음 곡 투표 <span>{time}초 남음</span>
      <strong>투표 보기 →</strong>
    </Link>;
  }
  if (!owner && !poll) return null;
  if (overlay && failed) return null;
  const available = queue.filter(r=>r.bookId===book && r.songId && r.status==="approved");
  const choices = selected.filter(id=>available.some(r=>r.id===id));
  const total = poll?.options.reduce((n,s)=>n+s.votes,0) ?? 0;
  const top = Math.max(0,...(poll?.options.map(s=>s.votes) ?? []));
  const tie = poll?.options.filter(s=>s.votes===top).length !== 1;
  const canVote = mode==="viewer" && poll && !poll.closed && voted!==poll.id && time>0 && !failed;
  return <section ref={card} id={mode === "viewer" ? "vote" : undefined} tabIndex={-1} className={"poll-card poll-"+mode} aria-label="실시간 신청곡 투표">
    <header><h2><BarChart3 size={20}/> 다음 곡 투표</h2>
      {poll && <b>{failed ? "연결 확인 중" : poll.closed ? "투표 종료" : time ? time+"초 남음" : "마감 확인 중"} · {total}표</b>}</header>
    {poll && <div className="poll-options">
      {poll.options.map((o,i)=>{
        const percent = total ? Math.round(o.votes*100/total) : 0;
        const win = poll.closed && top>0 && o.votes===top;
        const content = <><i style={{width:percent+"%"}}/><span>{win && (tie ? "공동 1위 · " : "1위 · ")}{i+1}. {o.title}<small>{o.artist}</small></span>
          <strong>{percent}%<small>{o.votes}표</small></strong></>;
        return canVote ? <button type="button" disabled={busy} key={i} onClick={()=>void sync(i+1,poll.id)}>{content}</button> :
          <div key={i} data-win={win}>{content}</div>;
      })}
    </div>}
    {mode==="viewer" && poll && !poll.closed && !failed && time>0 && (
      <details className="poll-help">
        <summary>방송 채팅으로 투표하려면?</summary>
        <p>방송인이 채팅 접수를 켠 채널에서 <b>!투표 1</b>처럼 원하는 곡 번호를 보내세요. {canVote && "채팅 접수 여부를 모르면 이 화면에서 곡을 눌러 주세요."}</p>
        <p>웹과 각 플랫폼은 별도로 집계해요. 채팅은 계정당 첫 유효표만 반영하고 회차별 중복 확인 코드는 마감 처리 시 삭제해요.</p>
      </details>
    )}
    {mode==="viewer" && poll && !poll.closed && (voted===poll.id || canVote) && <p>{voted===poll.id ? "참여 완료" : "원하는 곡을 누르면 바로 투표해요. 브라우저당 한 표예요. 중복·도배 방지를 위해 브라우저와 접속 IP에서 만든 회차별 코드를 마감 처리까지 사용해요."}</p>}
    {!overlay && failed && <p role="alert" className="poll-retry">최신 집계를 확인하지 못했어요. <button onClick={()=>void sync()}>다시 확인</button></p>}
    {owner && <>
      <p>전체 접수와 채팅 접수를 켜면 채팅에서 !투표 1처럼 번호로 참여할 수 있어요. 플랫폼 계정당 한 표이며 웹 투표와 별도로 참여할 수 있어요.</p>
      {poll===undefined && !failed && <p>투표 확인 중…</p>}
      {poll===null && <fieldset disabled={busy || failed}>
        <legend>재생 대기 중인 곡 2~5개를 선택하세요. 같은 곡은 한 번만 넣을 수 있어요.</legend>
        <div className="poll-pick">{available.map(r=><label key={r.id}>
          <input type="checkbox" checked={choices.includes(r.id)} disabled={choices.length>=5 && !choices.includes(r.id)}
            onChange={e=>setSelected(e.target.checked?[...choices,r.id]:choices.filter(id=>id!==r.id))}/>
          {r.title} · {r.artist}</label>)}</div>
        <div className="poll-actions"><select aria-label="투표 시간" value={duration} onChange={e=>setDuration(Number(e.target.value))}>
          {[30,60,120,300].map(t=><option key={t} value={t}>{t<60?"30초":t/60+"분"}</option>)}</select>
          <button disabled={choices.length<2} onClick={()=>void sync("start",undefined,choices,duration)}>투표 시작 · {choices.length}곡</button></div>
      </fieldset>}
      {poll && !poll.closed && chatActive && time>0 && !failed && (
        <button type="button" onClick={async () => {
          try {
            const options = poll.options.map((song,i)=>`${i+1}번 ${song.title}`).join(" / ");
            await navigator.clipboard.writeText(`다음 곡 투표! ${options} · 채팅에 !투표 1처럼 번호를 보내주세요. 계정당 한 표!`);
            setNotice("투표 안내를 복사했어요. 접수 중인 채널에 붙여 넣으세요.");
          } catch { setNotice("복사하지 못했어요. 채팅에 !투표 번호를 안내해 주세요."); }
        }}>채팅 투표 안내 복사</button>
      )}
      {poll?.closed && !failed && nextAction && top>0 && <>
        {tie && <p>공동 1위 중 다음에 부를 곡을 선택하세요.</p>}
        <div className="poll-actions">
          {poll.options.map((option,i)=>option.votes===top && (
            <button key={i} type="button" className="next-pick" disabled={busy || nextAction.saving}
              onClick={()=>void nextAction.reserve({poll:poll.id,choice:i+1,title:option.title,
                ids:queue.filter(r=>r.bookId===book && r.status==="approved").map(r=>r.id)})}>
              {i+1}번 {option.title} · 다음 곡으로 예약
            </button>
          ))}
        </div>
      </>}
      {poll && <div className="poll-actions">
        <button disabled={busy || failed || nextAction?.saving} onClick={()=>void sync(poll.closed?"clear":"close",poll.id)}>
          {poll.closed?"결과 내리고 새 투표 준비":"지금 마감"}</button>
      </div>}
      <p>시청자는 신청 페이지에서 참여해요. 후보가 대기열을 벗어나면 자동 마감돼요. 마감 후 예약하면 선정곡이 재생 대기 맨 앞으로 이동해요. 마감한 결과는 직접 내릴 때까지 공개돼요.</p>
      <label>OBS 브라우저 소스 주소 · 720 × 600
        <input readOnly value={obsUrl} onFocus={e=>e.target.select()}/></label>
      <button onClick={async()=>{try {await navigator.clipboard.writeText(obsUrl); setNotice("OBS 주소를 복사했어요.");}
        catch {setNotice("주소를 선택해 직접 복사해 주세요.");}}}>OBS 주소 복사</button>
    </>}
    {notice && <p role="status">{notice}</p>}
  </section>;
}

export function PollOverlay() {
  const {ownerId} = useParams();
  return ownerId && isUuid(ownerId) ? <LivePoll key={ownerId} book={ownerId} mode="obs"/> : null;
}
