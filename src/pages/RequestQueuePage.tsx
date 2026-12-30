import { editSettings, sameSettings, type SettingsEdit } from "../utils/requestDraft";
import { PerformanceGuide } from "../components/PerformanceGuide";
import { ReservationBar } from "../components/NextRequest";
import { useNextRequest } from "../hooks/useNextRequest";
import { LivePoll } from "../components/LivePoll";
import type { Song } from "../types/song";
import { usePreflight, useSavedLyricsDesign } from "../hooks/usePreflight";
import { LyricsReceiverStatus } from "../components/overlay/LyricsReceiverStatus";
import { RequestInsights } from "../components/RequestInsights";
import { ChzzkRequests } from "../components/ChzzkRequests";
import { SoopRequests } from "../components/SoopRequests";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Link, useNavigate, useParams, useSearchParams } from "react-router-dom";
import "./RequestQueuePage.css";
import { Wheel } from "./RequestWheelPage";
import { Vote, Disc3, LayoutList, List, Type, ChartNoAxesColumn, AudioLines, ListMusic, Settings2, Monitor, Inbox, ArrowDown, ArrowUp, Check, ChevronLeft, Copy, Play, RefreshCw, SkipForward, X } from "lucide-react";
import { confirmAsync, notify } from "../components/ui/feedback";
import { useBookDesign } from "../hooks/useBookDesign";
import { getBookAppearance } from "../utils/bookAppearance";
import { getChromeCssVars } from "../utils/color";
import {
  RequestConflictError,
  getAdminRequestRepository,
  getPublicRequestClient,
  normalizeSettings,
} from "../services/songRequestRepository";
import { DEFAULT_QUEUE_OVERLAY, buildQueueOverlayUrl, compareQueues, type QueueOverlaySettings } from "../utils/queueOverlay";
import { canTransition, moveInOrder, type PublicQueue, type RequestSettings, type RequestSource, type RequestStatus, type SongRequest } from "../utils/songRequest";

const deskViews = [
  { id: "cards", label: "카드형", Icon: LayoutList },
  { id: "compact", label: "간결하게", Icon: List },
  { id: "large", label: "큰 글씨", Icon: Type },
] as const;
type DeskView = typeof deskViews[number]["id"];

function readDeskView(key: string): DeskView {
  try {
    const value = localStorage.getItem(key);
    return deskViews.find(view => view.id === value)?.id ?? "cards";
  } catch { return "cards"; }
}

const panels = [
  ["queue", "대기열", ListMusic],
  ["wheel", "룰렛", Disc3],
  ["stats", "통계", ChartNoAxesColumn],
  ["poll", "실시간 투표", Vote],
  ["settings", "접수 설정", Settings2],
  ["obs", "OBS 설정", Monitor],
] as const;
type Panel = typeof panels[number][0];

const POLL_MS = 5000;
const sources: Record<RequestSource, string> = { web: "웹", chzzk: "치지직", soop: "SOOP", admin: "관리자" };

/** 관리자용 신청곡 대기열: 접수 켜기/끄기, 승인·거절, 순서 조정, 재생/완료 처리. (RequireOwner 안에서만 열린다) */
export function RequestQueuePage({ songs, loading, songError, reloadSongs }: {
  songs: Song[];
  loading: boolean;
  songError: string | null;
  reloadSongs: () => Promise<void>;
}) {
  const openedEditor = useRef(false);
  useEffect(() => {
    const refresh = () => {
      if (!openedEditor.current || document.hidden || loading) return;
      openedEditor.current = false;
      void reloadSongs();
    };
    window.addEventListener("focus", refresh);
    document.addEventListener("visibilitychange", refresh);
    return () => {
      window.removeEventListener("focus", refresh);
      document.removeEventListener("visibilitychange", refresh);
    };
  }, [loading, reloadSongs]);
  const { ownerId } = useParams();
  const navigate = useNavigate();
  const deskViewKey = "songbook:queue-view:v1:" + ownerId;
  const [deskView, setDeskView] = useState(() => readDeskView(deskViewKey));
  function selectView(view: DeskView) {
    setDeskView(view);
    try { localStorage.setItem(deskViewKey, view); }
    catch { notify("브라우저에 저장할 수 없어 지금 화면에만 적용했어요.", "error"); }
  }
  const { design } = useBookDesign(ownerId);
  const repo = useMemo(() => getAdminRequestRepository(), []);
  const [params, setParams] = useSearchParams();
  const panel: Panel = params.has("chzzk") ? "settings" : panels.find(([id])=>id===params.get("panel"))?.[0] ?? "queue";
  const [wheelOpened, setWheelOpened] = useState(panel==="wheel");
  const [chzzk, setChzzk] = useState("");
  const [soop, setSoop] = useState("");
  function openPanel(next: Panel) {
    if (next === "wheel") setWheelOpened(true);
    if (panel !== next) {
      const query = new URLSearchParams(params);
      query.delete("chzzk");
      if (next === "queue") query.delete("panel");
      else query.set("panel",next);
      setParams(query);
    }
    window.scrollTo({ top: 0, behavior: "instant" });
  }
  const [filter, setFilter] = useState<RequestSource | "all">("all");
  const loadId = useRef<symbol | null>(null);
  const [rows, setRows] = useState<SongRequest[]>([]);
  const [settings, setSettings] = useState<RequestSettings | null>(null);
  const [edit, setEdit] = useState<SettingsEdit | null>(null);
  const draft = edit?.value ?? settings;
  const conflict = !!(settings && edit && !sameSettings(settings,edit.base));
  const dirty = !!edit;
  const busyRef = useRef(false);
  function changeSettings(changes:Partial<RequestSettings>) {
    if (settings && !busyRef.current) setEdit(prev=>editSettings(settings,prev,changes));
  }
  useEffect(()=>{
    if (!dirty) return;
    function warn(event:BeforeUnloadEvent) { event.preventDefault(); event.returnValue = true; }
    window.addEventListener("beforeunload",warn);
    return ()=>window.removeEventListener("beforeunload",warn);
  },[dirty]);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState(false);
  const [qo, setQo] = useState<QueueOverlaySettings>(DEFAULT_QUEUE_OVERLAY);
  const [qoCopied, setQoCopied] = useState(false);
  const [pub, setPub] = useState<PublicQueue | null>(null);
  const [okAt, setOkAt] = useState<number | null>(null);

  const bookStyle = {
    "--book-accent": design.accentColor,
    "--book-background": design.backgroundColor,
    "--book-surface": design.surfaceColor,
    "--book-text": design.textColor,
    ...getChromeCssVars(design.backgroundColor),
    ...getBookAppearance(design),
    color: "var(--book-chrome-text)",
  } as React.CSSProperties;

  const reload = useCallback(async () => {
    if (!ownerId) return;
    // A manual refresh or mutation supersedes any unfinished poll.
    const id = Symbol();
    loadId.current = id;
    try {
      const [list, s] = await Promise.all([repo.list(ownerId), repo.getSettings(ownerId)]);
      if (loadId.current !== id) return;
      setRows(list);
      setSettings(s);
      setEdit(prev=>prev && sameSettings(prev.value,s) ? null : prev);
      setError(null);
      setOkAt(Date.now());
      // OBS 대기열 화면이 읽는 것과 같은 공개 대기열을 읽어 반영 상태를 비교한다 (실패해도 관리 기능에는 영향 없음)
      try {
        const latest = await getPublicRequestClient().getQueue(ownerId);
        if (loadId.current === id) setPub(latest);
      } catch {
        if (loadId.current === id) setPub(null);
      }
    } catch (e) {
      if (loadId.current !== id) return;
      setPub(null);
      setError(e instanceof Error ? e.message : "신청곡을 불러오지 못했어요.");
    } finally {
      if (loadId.current === id) loadId.current = null;
    }
  }, [repo, ownerId]);

  useEffect(() => {
    const first = window.setTimeout(() => void reload(), 0);
    const refresh = () => {
      if (document.visibilityState === "visible" && !busyRef.current && !loadId.current) void reload();
    };
    const id = window.setInterval(refresh, POLL_MS);
    document.addEventListener("visibilitychange", refresh);
    return () => {
      loadId.current = null;
      document.removeEventListener("visibilitychange", refresh);
      window.clearTimeout(first);
      window.clearInterval(id);
    };
  }, [reload]);

  /** 한 번에 하나의 동작만 (연타/동시 클릭 방지). 끝나면 최신 목록을 다시 읽는다. */
  async function act(fn: () => Promise<unknown>, okText?: string) {
    if (busyRef.current) return;
    loadId.current = null;
    busyRef.current = true;
    setBusy(true);
    try {
      await fn();
      if (okText) notify(okText);
    } catch (e) {
      notify(e instanceof RequestConflictError ? e.message : e instanceof Error ? e.message : "처리하지 못했어요.", "error");
    } finally {
      busyRef.current = false;
      setBusy(false);
      await reload();
      // 같은 브라우저에서 열린 OBS 대기열 화면에 즉시 알림 (다른 기기의 OBS 는 4초 주기 조회로 따라온다)
      try {
        if (ownerId) {
          const bc = new BroadcastChannel("songbook-request-queue");
          bc.postMessage(ownerId);
          bc.close();
        }
      } catch {
        /* 미지원 환경 */
      }
    }
  }

  const nextAction = useNextRequest(ownerId ?? "", reload);
  const chatIssues = [["치지직", chzzk], ["SOOP", soop]]
    .filter(([, state]) => ["확인 필요", "재연결 필요", "연결 확인 중"].includes(state))
    .map(([name, state]) => name + " " + state);
  const pending = rows.filter((r) => r.status === "pending");
  const queue = rows
    .filter((r) => r.status === "approved" || r.status === "playing")
    .sort((a, b) => Number(b.status === "playing") - Number(a.status === "playing") || a.position - b.position);
  const finished = rows.filter((r) => r.status === "done" || r.status === "rejected" || r.status === "canceled");
  const approvedIds = queue.filter((r) => r.status === "approved").map((r) => r.id);

  const book = useMemo(() => new Map(songs.filter(song => song.ownerId === ownerId)
    .map(song => [song.id, song])), [songs, ownerId]);
  const savedDesign = useSavedLyricsDesign(ownerId);
  const { inspect, toggle } = usePreflight(savedDesign);
  function getPrep(id: string | null) {
    const song = id && book.get(id);
    return song ? inspect(song) : undefined;
  }
  const readyCount = queue.filter(r => r.status === "approved" && getPrep(r.songId)?.issues.length === 0).length;
  function preparation(r: SongRequest) {
    if (loading || songError) return null;
    const prep = getPrep(r.songId);
    if (!prep) return <p className="mt-2 text-xs">노래책에서 곡을 찾을 수 없어요</p>;
    const path = `/books/${ownerId}/songs/${encodeURIComponent(prep.song.id)}`;
    const fix = (label: string, suffix: string) => (
      <Link key={label} to={path + suffix} target="_blank" rel="noopener noreferrer"
        onClick={() => { openedEditor.current = true; }}
        className="rounded-lg border px-2 py-1.5 hover:underline" style={box}
        aria-label={`${r.title} · ${label} 수정 (새 탭)`}>{label} ↗</Link>
    );
    return (
      <div className="mt-2 flex flex-wrap items-center gap-1.5 text-xs" data-testid="song-prep">
        {!prep.issues.length && <span className="inline-flex items-center gap-1 font-semibold"><Check size={14}/>반주·싱크 확인{prep.local && " · 이 브라우저"}</span>}
        {!prep.mr && !prep.external && fix("MR 없음", "/edit#mr")}
        {!prep.synced && fix(!prep.lyrics ? "가사 없음" : prep.syncLabel, "#lyrics")}
        {!prep.mr && prep.synced && <label><input type="checkbox" checked={prep.external} onChange={() => toggle(prep.song)} /> 외부 반주 준비함</label>}
        {!!prep.captions?.blank.length && fix(`자막 공백 ${prep.captions.blank.length}줄`, "#lyrics")}
        {!!prep.captions?.partial.length && <span>일부 자막 없음 {prep.captions.partial.length}줄</span>}
        {!!(prep.captions?.blank.length || prep.captions?.partial.length) && <Link className="underline"
          to={`/books/${ownerId}/broadcast-prep?song=${encodeURIComponent(prep.song.id)}`}>두 화면 비교</Link>}
        {!prep.captions && prep.missingPronunciation && fix("한글 발음 추가 (선택)", "#lyrics")}
      </div>
    );
  }

  const sourceCounts = (Object.keys(sources) as RequestSource[]).map((source) => ({
    source,
    pending: pending.filter((row) => row.source === source).length,
    approved: queue.filter((row) => row.source === source && row.status === "approved").length,
  })).filter((item) => item.pending || item.approved);

  const visiblePending = filter === "all" ? pending : pending.filter((row) => row.source === filter);
  const nowPlaying = queue.find((r) => r.status === "playing") ?? null;
  const nextUp = queue.find((r) => r.status === "approved") ?? null;
  const obsState = compareQueues(rows, pub);
  const updatedText = okAt ? new Date(okAt).toLocaleTimeString("ko-KR", { hour12: false }) : "-";

  const setStatus = (r: SongRequest, to: RequestStatus, text?: string) => {
    if (!canTransition(r.status, to)) return;
    void act(() => repo.setStatus(r.id, to), text);
  };

  const songPath = (r: SongRequest) => `/books/${ownerId}/songs/${r.songId}/sing?request=${encodeURIComponent(r.id)}`;

  async function play(r: SongRequest) {
    if (!r.songId || !ownerId || busyRef.current) return;
    let started = false;
    await act(async () => {
      await repo.startPlaying(ownerId, r.id);
      started = true;
    });
    // 기존 노래 부르기 화면을 그대로 연다 (신청 id 는 오버레이에 신청자 이름을 보여주는 데만 쓰인다)
    if (started) navigate(songPath(r));
  }

  const url = `${window.location.origin}/books/${ownerId}/request`;
  const obsUrl = ownerId ? buildQueueOverlayUrl(window.location.origin, ownerId, qo) : "";
  const muted = { color: "var(--book-chrome-muted, rgba(255,255,255,0.55))" } as const;
  const box = { backgroundColor: "var(--book-chrome-surface, rgba(255,255,255,0.05))", borderColor: "var(--book-chrome-border, rgba(255,255,255,0.12))" } as const;
  const smallBtn = "inline-flex items-center gap-1 rounded-lg border px-2.5 min-h-[36px] text-[12.5px] disabled:opacity-40";

  const copyUrl = async () => {
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1500);
    } catch {
      openPanel("settings");
      notify("접수 설정에서 시청자 신청 주소를 직접 복사해 주세요.", "error");
    }
  };

  return (
    <main className="book-focus broadcast-desk min-h-screen px-4 pb-16 pt-6 sm:px-7" style={bookStyle} data-testid="request-queue-page" data-desk-view={deskView}>
      <div className="mx-auto max-w-6xl">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3 text-xs" style={muted}>
          <Link to={`/books/${ownerId}`}  className="inline-flex items-center gap-1">
            <ChevronLeft size={16} /> 노래책
          </Link>
          <Link className="ml-auto" target="_blank" rel="noopener noreferrer" to={`/guide?book=${ownerId}&group=방송 진행`} aria-label="사용 가이드 새 탭에서 열기">사용 가이드 ↗</Link>
          <div className="flex items-center gap-3" data-testid="sum-note">
            <span>{error ? "갱신 실패 · " : ""}마지막 갱신 {updatedText}</span>
            <button type="button" onClick={() => { void reloadSongs(); void act(async () => undefined); }} disabled={busy} className="inline-flex items-center gap-1" aria-label="새로고침">
              <RefreshCw size={13} /> 새로고침
            </button>
          </div>
        </div>
        <header className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <h1 className="text-xl sm:text-2xl font-bold tracking-tight">신청곡 대기열</h1>
          {panel !== "settings" && <button className={smallBtn + " desk-primary"} onClick={copyUrl}>
            {copied ? <Check size={15} /> : <Copy size={15} />} {copied ? "복사됨" : "신청 주소 복사"}
          </button>}
        </header>
        <div className="desk-summary">
          <button type="button" onClick={() => openPanel("settings")} title="접수 설정 열기">
            <span className="desk-badge" data-open={!!settings?.accepting && !error}>
              {error ? "상태 미확인" : !settings ? "확인 중" : settings.accepting ? "전체 접수 중" : "전체 접수 꺼짐"}
            </span>
            {chzzk && <span data-live={chzzk === "접수 중"}>치지직 <b>{chzzk}</b></span>}
            {soop && <span data-live={soop === "접수 중"}>SOOP <b>{soop}</b></span>}
            <span className="desk-status-link">접수 설정 <Settings2 size={14} aria-hidden/></span>
          </button>
        </div>
        <nav aria-label="신청곡 관리" className="desk-tabs">
          {panels.map(([id, label, Icon]) => (
            <button type="button" key={id} aria-current={panel===id ? "page" : undefined} aria-pressed={panel === id} onClick={() => openPanel(id)}>
              <Icon aria-hidden size={17} />{label}
              {id === "queue" && okAt && !error && <b aria-label={`재생 대기 ${approvedIds.length}곡`}>{approvedIds.length}</b>}
              {id === "settings" && dirty && <small>미저장</small>}
            </button>
          ))}
        </nav>

        {chatIssues.length > 0 && panel !== "settings" && (
          <div className="next-receipt" role="status">
            <span>{chatIssues.join(" · ")} — 일부 신청과 투표가 누락될 수 있어요.</span>
            <button type="button" onClick={() => openPanel("settings")}>연결 확인하기</button>
          </div>
        )}
        <ReservationBar action={nextAction} ids={approvedIds} />
        {(wheelOpened || panel === "wheel") && ownerId && <div hidden={panel !== "wheel"}>
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <h2 className="font-bold text-lg">신청곡 룰렛</h2>
            <Link className={smallBtn} style={box} to={`/books/${ownerId}/request-wheel`} target="_blank" rel="noopener noreferrer">
              새 탭에서 별도 추첨 ↗
            </Link>
          </div>
          <Wheel key={ownerId} book={ownerId} embedded nextAction={nextAction} />
        </div>}
        {panel==="poll" && ownerId && <LivePoll key={`poll-${ownerId}`} mode="owner" book={ownerId} queue={queue}
          nextAction={nextAction} chatActive={!!settings?.accepting && !error && (chzzk === "접수 중" || soop === "접수 중")} /> }
        {panel === "stats" && ownerId && <RequestInsights songs={songs} key={`stats-${ownerId}`} repo={repo} bookId={ownerId} labels={sources} />}
        {error && (
          <div role="alert" className="rounded-xl border px-4 py-3 text-[13px] mb-4" style={box} data-testid="request-error">
            {error}
          </div>
        )}

        <div hidden={panel !== "settings"}>
          <div className="desk-config-grid">
          <section id="request-settings" className="rounded-xl border p-4 mb-6" style={box} aria-labelledby="req-set">
            <h2 id="req-set" className="text-lg font-bold mb-2">신청 조건</h2>
            <label className="desk-toggle">
              <input
                type="checkbox"
                data-testid="accepting-toggle"
                checked={draft?.accepting ?? false}
                disabled={!draft || busy}
                onChange={(e) => changeSettings({ accepting: e.target.checked })}
                className="h-4 w-4 accent-[var(--book-accent,#fbbf24)]"
              />
              <span>시청자 신청곡 받기</span><b>{draft?.accepting ? "켜짐" : "꺼짐"}</b>
            </label>
            <div className="grid grid-cols-2 gap-3 mt-2">
              <label className="text-[12px]" style={muted}>
                대기열 최대 곡 수
                <input type="number" min={1} max={200} disabled={!draft || busy} data-testid="max-queue" value={draft?.maxQueue ?? 30} onChange={(e) => changeSettings({ maxQueue: Number(e.target.value) })} className="book-input w-full mt-1 rounded-lg border px-3 py-2 text-[13px] outline-none" style={{ ...box, color: "var(--book-chrome-text)" }} />
              </label>
              <label className="text-[12px]" style={muted}>
                1인당 동시 신청 수
                <input type="number" min={1} max={10} disabled={!draft || busy} data-testid="per-user-max" value={draft?.perUserMax ?? 2} onChange={(e) => changeSettings({ perUserMax: Number(e.target.value) })} className="book-input w-full mt-1 rounded-lg border px-3 py-2 text-[13px] outline-none" style={{ ...box, color: "var(--book-chrome-text)" }} />
              </label>
            </div>
            <div className="flex flex-wrap items-center gap-2 mt-3">
              <button
                type="button"
                data-testid="save-settings"
                disabled={!dirty || busy || conflict || !!error}
                onClick={() => ownerId && edit && void act(async () => {
                  const latest = await repo.getSettings(ownerId);
                  if (!sameSettings(edit.base, latest)) {
                    setSettings(latest);
                    throw new Error("다른 화면에서 설정이 변경됐어요. 최신 설정을 확인하세요.");
                  }
                  const next = normalizeSettings(edit.value);
                  await repo.saveSettings(ownerId,next);
                  setSettings(next);
                  setEdit(null);
                }, "접수 설정을 저장했어요.")}
                className="rounded-lg px-3 min-h-[40px] text-[13px] font-semibold disabled:opacity-40"
                style={{ backgroundColor: "var(--book-accent,#fbbf24)", color: "var(--book-accent-foreground)" }}
              >
                설정 저장
              </button>
              {dirty && <button type="button" className={smallBtn} disabled={busy} onClick={()=>setEdit(null)}>{conflict ? "최신 설정 불러오기" : "변경 취소"}</button>}
              {conflict && settings ? <p className="desk-conflict" role="alert">
                다른 화면에서 설정을 바꿨어요. 현재 접수 {settings.accepting ? "켜짐" : "꺼짐"} · 최대 {settings.maxQueue}곡 · 1인 {settings.perUserMax}곡입니다. 최신 설정을 불러오면 작성 중인 변경은 사라져요.
              </p> : dirty && <span className="text-xs font-medium" role="status">저장해야 적용돼요.</span>}
              <span className="text-[12px]" style={muted}>같은 곡 중복·도배(20초 간격, 1시간 10회)는 서버가 자동으로 막아요.</span>
            </div>
          </section>
          <section className="desk-share rounded-xl border p-4 mb-6" style={box}>
            <h2 className="text-lg font-bold">시청자 신청 주소</h2>
            <p className="text-sm mt-2" style={muted}>방송 설명란이나 채팅 공지에 공유하세요. 로그인 없이 신청할 수 있어요.</p>
            <div className="mt-4 flex flex-wrap items-center gap-2">
              <input readOnly aria-label="시청자 신청 주소" data-testid="request-url" value={url} onFocus={(e) => e.currentTarget.select()} className="book-input flex-1 min-w-[12rem] rounded-lg border px-3 py-2 text-[12.5px] outline-none" style={{ ...box, color: "var(--book-chrome-text)" }} />
              <button
                type="button"
                className={smallBtn}
                style={box}
                onClick={copyUrl}
              >
                {copied ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />} {copied ? "복사됨" : "주소 복사"}
              </button>
            </div>
            <a className="desk-open-link" href={url} target="_blank" rel="noreferrer">시청자 화면 확인 ↗</a>
          </section>
          </div>

          {(chzzk || soop) && <h2 className="mb-3 text-lg font-bold">채팅 연결</h2>}
          <div className="desk-chats">
            {ownerId && <ChzzkRequests onStatus={setChzzk} key={"chzzk-"+ownerId} bookId={ownerId} accepting={error ? null : settings?.accepting} settingsDirty={!!dirty} />}
            {ownerId && <SoopRequests onStatus={setSoop} key={`soop-${ownerId}`} onQueued={() => { if (!busyRef.current && !loadId.current) void reload(); }} bookId={ownerId} accepting={error ? null : settings?.accepting} />}
          </div>
        </div>

        <section id="obs-settings" hidden={panel !== "obs"} className="rounded-xl border px-4 py-3 mb-6" style={box} aria-labelledby="req-obs" data-testid="obs-queue-section">
          <h2 id="req-obs" className="text-lg font-bold mb-2">OBS 대기열 화면 주소</h2>
          <p className="text-sm mb-3">OBS에서 소스 추가 → 브라우저를 선택하고 아래 주소를 붙여 넣으세요.</p>
          <details className="mb-4 text-[13px] leading-relaxed" style={muted}>
            <summary className="cursor-pointer">공개 범위와 목록 갱신 안내</summary>
            공개 주소에는 곡과 가수만 표시돼요. 신청자는 OBS 브라우저에서 소유자로 로그인한 경우에만 표시할 수 있어요.
            변경 사항은 몇 초 뒤 반영돼요. 목록 일치는 서버 공개 대기열 기준이며 OBS 실행 여부는 확인할 수 없어요.
          </details>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 mb-2 text-[12px]">
            <label className="block" style={muted}>대기 곡 수
              <input type="number" min={1} max={12} data-testid="qo-n" value={qo.n} onChange={(e) => setQo((v) => ({ ...v, n: Math.min(12, Math.max(1, Number(e.target.value) || 1)) }))} className="book-input w-full mt-1 rounded-lg border px-2 py-1.5 text-[13px] outline-none" style={{ ...box, color: "var(--book-chrome-text)" }} />
            </label>
            <label className="block" style={muted}>글자 크기
              <input type="number" min={12} max={96} data-testid="qo-fs" value={qo.fs} onChange={(e) => setQo((v) => ({ ...v, fs: Math.min(96, Math.max(12, Number(e.target.value) || 12)) }))} className="book-input w-full mt-1 rounded-lg border px-2 py-1.5 text-[13px] outline-none" style={{ ...box, color: "var(--book-chrome-text)" }} />
            </label>
            <label className="block" style={muted}>정렬
              <select data-testid="qo-align" value={qo.align} onChange={(e) => setQo((v) => ({ ...v, align: e.target.value as QueueOverlaySettings["align"] }))} className="book-input w-full mt-1 rounded-lg border px-2 py-1.5 text-[13px] outline-none" style={{ ...box, color: "var(--book-chrome-text)" }}>
                <option value="left">왼쪽</option><option value="center">가운데</option><option value="right">오른쪽</option>
              </select>
            </label>
            <label className="block" style={muted}>배경 불투명도 %
              <input type="number" min={0} max={100} data-testid="qo-bg" value={qo.bg} onChange={(e) => setQo((v) => ({ ...v, bg: Math.min(100, Math.max(0, Number(e.target.value) || 0)) }))} className="book-input w-full mt-1 rounded-lg border px-2 py-1.5 text-[13px] outline-none" style={{ ...box, color: "var(--book-chrome-text)" }} />
            </label>
          </div>
          <div className="flex flex-wrap gap-2">
            <input readOnly aria-label="OBS 대기열 주소" data-testid="obs-queue-url" value={obsUrl} onFocus={(e) => e.currentTarget.select()} className="book-input flex-1 min-w-[12rem] rounded-lg border px-3 py-2 text-[12.5px] outline-none" style={{ ...box, color: "var(--book-chrome-text)" }} />
            <button type="button" className={smallBtn} style={box} onClick={async () => { try { await navigator.clipboard.writeText(obsUrl); setQoCopied(true); window.setTimeout(() => setQoCopied(false), 1500); } catch { notify("복사하지 못했어요. 주소를 직접 선택해서 복사해주세요.", "error"); } }}>
              {qoCopied ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />} {qoCopied ? "복사됨" : "주소 복사"}
            </button>
            <a href={obsUrl} target="_blank" rel="noreferrer" className={smallBtn} style={box} data-testid="obs-queue-open">미리보기 열기</a>
            <button type="button" className={smallBtn} style={box} data-testid="to-studio" onClick={() => navigate(`/books/${ownerId}/overlay-studio`)}>Overlay Studio 에서 꾸미기</button>
          </div>
          {panel === "obs" && ownerId && (
            <div className="mt-4 rounded-xl bg-[#181525] text-white"><LyricsReceiverStatus bookId={ownerId} /></div>
          )}
        </section>

        <div hidden={panel !== "queue"}>
          <section className="desk-stage mb-4 overflow-hidden rounded-2xl border" aria-label="방송 현황" data-testid="broadcast-summary">
            <div className="grid grid-cols-1 sm:grid-cols-2">
              <div className="flex min-w-0 items-center gap-5 p-5 sm:p-6" data-testid="sum-current">
                <div className="desk-disc" aria-hidden="true" />
                <div className="min-w-0">
                  <h2 className="mb-1 flex items-center gap-2 text-sm font-semibold"><AudioLines size={17} />현재 곡</h2>
                  <p className="truncate text-xl font-bold sm:text-2xl" title={nowPlaying?.title}>{nowPlaying?.title ?? "재생 중인 곡이 없어요"}</p>
                  <p className="mt-1 truncate text-sm" style={muted}>{nowPlaying ? `${nowPlaying.artist} · ${nowPlaying.requesterName} 님 신청` : "대기열에서 재생할 곡을 선택하세요."}</p>
                </div>
              </div>
              <div className="desk-next min-w-0 self-center px-5 py-4 sm:px-8" data-testid="sum-next">
                <h2 className="mb-1 flex items-center gap-2 text-sm font-semibold"><ListMusic size={17} />다음 곡</h2>
                <p className="truncate text-xl font-bold" title={nextUp?.title}>{nextUp?.title ?? "다음 곡이 없어요"}</p>
                <p className="mt-1 truncate text-sm" style={muted}>{nextUp ? `${nextUp.artist} · ${nextUp.requesterName} 님 신청` : "재생 대기 중인 신청곡이 여기에 표시돼요."}</p>
              </div>
            </div>
            <div className="flex flex-wrap items-center justify-between gap-2 border-t px-5 py-3 text-[13px]" style={{ borderColor: "var(--book-chrome-border)" }}>
              <span data-testid="sum-pending" aria-live="polite">확인 대기 <b>{pending.length}건</b>　·　재생 대기 <b>{approvedIds.length}곡</b></span>
              <button className="inline-flex items-center gap-2 text-xs underline-offset-4 hover:underline" data-testid="sum-obs"
                onClick={() => openPanel("obs")} aria-controls="obs-settings">
                <Monitor size={14} />OBS 공개 대기열 · {obsState === "synced" ? "목록 일치" : obsState === "pending" ? "반영 대기 중" : "확인 불가"}
              </button>
            </div>
          </section>

          <div className="desk-columns mb-5 grid items-start gap-5" data-waiting={pending.length > 0}>
            <div className="grid min-w-0 gap-4">
              {ownerId && okAt && !error && !loading && !songError && (
                <PerformanceGuide rows={rows} bookId={ownerId} now={okAt} getPrep={getPrep} />
              )}
              <section className="desk-column" aria-labelledby="req-pending">
                <h2 id="req-pending" className="flex items-center gap-2 text-lg font-bold"><Inbox size={19} />확인 대기 <span>{pending.length}</span></h2>
                {(sourceCounts.some(entry => entry.pending > 0) || filter !== "all") && (
                  <div className="mb-3 flex flex-wrap gap-1.5" role="group" aria-label="확인 대기 경로 필터">
                    <button aria-pressed={filter === "all"} onClick={() => setFilter("all")}>전체 {pending.length}</button>
                    {(Object.keys(sources) as RequestSource[]).map((source) => {
                      const count = sourceCounts.find((entry) => entry.source === source)?.pending ?? 0;
                      return count || filter === source ? (
                        <button key={source} aria-pressed={filter === source} onClick={() => setFilter(source)}>
                          {sources[source]} {count}
                        </button>
                      ) : null;
                    })}
                  </div>
                )}
                {!visiblePending.length && <p className="desk-empty" style={muted} data-testid="pending-empty">
                  {filter !== "all" ? `${sources[filter]} 확인 대기가 없어요.` : error ? "목록을 다시 확인해 주세요." : !okAt ? "목록 확인 중" : "새 신청이 없어요."}
                  {filter !== "all" && pending.length > 0 && <button className="ml-2 underline" onClick={() => setFilter("all")}>
                    다른 경로 {pending.length}건 보기
                  </button>}
                </p>}
                <ul className="flex flex-col gap-2" data-testid="pending-list">
                  {visiblePending.map((r) => (
                    <Row key={r.id} r={r} prep={preparation(r)}>
                      <button type="button" data-testid="approve" disabled={busy} onClick={() => setStatus(r, "approved")} className={smallBtn + " desk-primary"}><Check className="h-3.5 w-3.5" /> 승인</button>
                      <button type="button" data-testid="reject" disabled={busy} onClick={() => setStatus(r, "rejected")} className={smallBtn} style={box}><X className="h-3.5 w-3.5" /> 거절</button>
                    </Row>
                  ))}
                </ul>
              </section>
            </div>

            <section className="desk-column" aria-labelledby="req-queue">
              <div className="desk-view-bar">
                <h2 id="req-queue" className="flex items-center gap-2 text-lg font-bold"><ListMusic size={20} />재생 목록 <span>{queue.length}</span></h2>
                <div className="desk-view-switch" role="group" aria-label="관리 목록 보기" title="이 브라우저의 관리 화면에만 적용돼요">
                  {deskViews.map(({ id, label, Icon }) => (
                    <button key={id} type="button" aria-pressed={deskView === id} onClick={() => selectView(id)}>
                      <Icon size={15} aria-hidden="true"/>{label}
                    </button>
                  ))}
                </div>
              </div>
              {queue.length > 0 && ownerId && (
                <details className="mb-3 rounded-xl border p-3" style={box}>
                  <summary className="cursor-pointer text-sm font-semibold">
                    {loading ? "곡 정보 확인 중…" : songError ? "곡 정보를 불러오지 못했어요. 새로고침해 주세요." :
                      `대기곡 점검 통과 ${readyCount}곡 · 확인 필요 ${approvedIds.length - readyCount}곡`}
                  </summary>
                  <p className="mt-1 mb-2 text-xs leading-relaxed" style={muted}>
                    반주와 싱크를 점검해요. {savedDesign && savedDesign !== "error" ? "저장한 자막 설정에서 한 줄 전체가 비면 확인이 필요해요." : "저장한 설정 미확인 · 자막 공백은 집계에서 제외해요."} 외부 반주 확인은 이 화면에서만 유지돼요. 재생과 송출은 직접 확인해 주세요.
                  </p>
                  {sourceCounts.length > 0 && (
                    <ul aria-label="신청 경로별 현황" className="mt-3 flex min-h-8 flex-wrap items-center gap-x-4 gap-y-1 text-xs" style={muted}>
                      {sourceCounts.map(({ source, pending, approved }) => (
                        <li key={source}>{sources[source]} · 확인 대기 {pending}건 · 재생 대기 {approved}곡</li>
                      ))}
                    </ul>
                  )}
                </details>
              )}
              {queue.length === 0 && <p className="desk-empty" style={muted}>채팅 신청곡과 승인한 웹 신청곡이 여기에 표시돼요.</p>}
              <ol className="flex flex-col gap-2" data-testid="queue-list">
                {queue.map((r) => {
                  const i = approvedIds.indexOf(r.id);
                  return (
                    <Row key={r.id} r={r} prep={preparation(r)} rank={i >= 0 ? i + 1 : undefined}>
                      {r.status === "playing" ? (
                        <>
                          <span className="text-[12px] font-semibold" style={{ color: "var(--book-chrome-text)" }}>▶ 재생 중</span>
                          {r.songId && <Link className={smallBtn} style={box} to={songPath(r)}>
                            화면 열기
                          </Link>}
                          <button type="button" data-testid="finish" disabled={busy} onClick={() => setStatus(r, "done")} className={smallBtn} style={box}><Check className="h-3.5 w-3.5" /> 완료</button>
                          <button type="button" data-testid="skip" disabled={busy || !ownerId} title="대기열 맨 뒤로 보내요" onClick={() => ownerId && void act(() => repo.skip(ownerId, r.id), "맨 뒤로 보냈어요.")} className={smallBtn} style={box}><SkipForward className="h-3.5 w-3.5" /> 건너뛰기</button>
                          <button type="button" data-testid="cancel" disabled={busy} onClick={() => setStatus(r, "canceled")} className={smallBtn} style={box}><X className="h-3.5 w-3.5" /> 취소</button>
                        </>
                      ) : (
                        <>
                          <button type="button" data-testid="move-up" aria-label="위로" disabled={busy || i <= 0} onClick={() => void act(() => repo.reorder(moveInOrder(approvedIds, r.id, -1)))} className={smallBtn} style={box}><ArrowUp className="h-3.5 w-3.5" /></button>
                          <button type="button" data-testid="move-down" aria-label="아래로" disabled={busy || i < 0 || i >= approvedIds.length - 1} onClick={() => void act(() => repo.reorder(moveInOrder(approvedIds, r.id, 1)))} className={smallBtn} style={box}><ArrowDown className="h-3.5 w-3.5" /></button>
                          <button type="button" data-testid="play" disabled={busy || !r.songId} title={r.songId ? "" : "노래책에서 삭제된 곡이에요"} onClick={() => void play(r)} className={smallBtn} style={box}><Play className="h-3.5 w-3.5" /> 재생</button>
                          <button type="button" data-testid="skip" disabled={busy || !ownerId || i >= approvedIds.length - 1} title="대기열 맨 뒤로 보내요" onClick={() => ownerId && void act(() => repo.skip(ownerId, r.id), "맨 뒤로 보냈어요.")} className={smallBtn} style={box}><SkipForward className="h-3.5 w-3.5" /> 건너뛰기</button>
                          <button type="button" data-testid="remove" disabled={busy} onClick={() => setStatus(r, "canceled")} className={smallBtn} style={box}><X className="h-3.5 w-3.5" /> 취소</button>
                        </>
                      )}
                    </Row>
                  );
                })}
              </ol>
            </section>

          </div>

          <details className="rounded-xl border" style={box}>
            <summary className="cursor-pointer select-none px-4 py-3 text-[13.5px] font-medium min-h-[44px] flex items-center">처리된 신청 ({finished.length})</summary>
            <div className="px-4 pb-4">
              <ul className="flex flex-col gap-2" data-testid="finished-list">
                {finished.map((r) => (
                  <Row key={r.id} r={r}>
                    <span className="text-[12px]" style={muted}>{r.status === "done" ? "완료" : r.status === "canceled" ? "취소" : "거절"}</span>
                    {(r.status === "rejected") && <button type="button" disabled={busy} onClick={() => setStatus(r, "pending", "확인 대기로 되돌렸어요.")} className={smallBtn} style={box}>되돌리기</button>}
                  </Row>
                ))}
              </ul>
              {finished.length > 0 && ownerId && (
                <button
                  type="button"
                  disabled={busy}
                  className={`${smallBtn} mt-3`}
                  style={box}
                  onClick={async () => {
                    const ok = await confirmAsync({ title: "처리된 기록을 지울까요?", message: "완료/거절된 신청 기록만 삭제돼요. 대기 중인 신청은 그대로예요.", confirmLabel: "기록 삭제", tone: "danger" });
                    if (ok) void act(() => repo.clearFinished(ownerId), "처리된 기록을 지웠어요.");
                  }}
                >
                  처리된 기록 지우기
                </button>
              )}
            </div>
          </details>
        </div>

      </div>
    </main>
  );
}

function Row({ r, children, prep, rank }: { r: SongRequest; rank?: number; prep?: React.ReactNode; children: React.ReactNode }) {
  return (
    <li id={"queue-item-" + r.id} tabIndex={-1} className="desk-row" data-testid="request-row" data-status={r.status}>
      <div className="desk-meta min-w-0 flex-1 basis-36">
        <div className="flex min-w-0 items-center gap-2">
          {rank !== undefined && <span className="desk-rank" data-next={rank === 1}>
            <span className="sr-only">대기 순번 </span>{String(rank).padStart(2,"0")}
          </span>}
          {r.status === "playing" && <AudioLines aria-hidden="true" className="shrink-0" size={18}/>}
          <div className="desk-title truncate text-[15px] font-semibold" title={r.title}>{r.title}</div>
        </div>
        <div className="mt-1 truncate text-xs text-[var(--book-chrome-muted)]" title={r.artist + " · " + r.requesterName}>
          {r.artist} · {sources[r.source]} · {r.requesterName}
        </div>
        {prep}
      </div>
      <div className="flex flex-wrap items-center gap-1.5">{children}</div>
    </li>
  );
}
