import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { ArrowDown, ArrowUp, Check, ChevronLeft, Copy, Play, RefreshCw, SkipForward, X } from "lucide-react";
import { confirmAsync, notify } from "../components/ui/feedback";
import { SoopRequests } from "../components/SoopRequests";
import { ChzzkRequests } from "../components/ChzzkRequests";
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

const POLL_MS = 5000;
const sources: Record<RequestSource, string> = { web: "웹", chzzk: "치지직", soop: "SOOP", admin: "관리자" };

/** 관리자용 신청곡 대기열: 접수 켜기/끄기, 승인·거절, 순서 조정, 재생/완료 처리. (RequireOwner 안에서만 열린다) */
export function RequestQueuePage() {
  const { ownerId } = useParams();
  const navigate = useNavigate();
  const { design } = useBookDesign(ownerId);
  const repo = useMemo(() => getAdminRequestRepository(), []);
  const [rows, setRows] = useState<SongRequest[]>([]);
  const [settings, setSettings] = useState<RequestSettings | null>(null);
  const [draft, setDraft] = useState<RequestSettings | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const busyRef = useRef(false);
  const [soopActive, setSoopActive] = useState(false);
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
    color: design.textColor,
  } as React.CSSProperties;

  const reload = useCallback(async () => {
    if (!ownerId) return;
    try {
      const [list, s] = await Promise.all([repo.list(ownerId), repo.getSettings(ownerId)]);
      setRows(list);
      setSettings(s);
      setDraft((d) => d ?? s);
      setError(null);
      setOkAt(Date.now());
      // OBS 대기열 화면이 읽는 것과 같은 공개 대기열을 읽어 반영 상태를 비교한다 (실패해도 관리 기능에는 영향 없음)
      try {
        setPub(await getPublicRequestClient().getQueue(ownerId));
      } catch {
        setPub(null);
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : "신청곡을 불러오지 못했어요.");
    }
  }, [repo, ownerId]);

  useEffect(() => {
    const first = window.setTimeout(() => void reload(), 0);
    const id = window.setInterval(() => {
      if (document.visibilityState === "visible" && !busyRef.current) void reload();
    }, POLL_MS);
    return () => {
      window.clearTimeout(first);
      window.clearInterval(id);
    };
  }, [reload]);

  /** 한 번에 하나의 동작만 (연타/동시 클릭 방지). 끝나면 최신 목록을 다시 읽는다. */
  async function act(fn: () => Promise<unknown>, okText?: string) {
    if (busyRef.current) return;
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

  const pending = rows.filter((r) => r.status === "pending");
  const queue = rows
    .filter((r) => r.status === "approved" || r.status === "playing")
    .sort((a, b) => Number(b.status === "playing") - Number(a.status === "playing") || a.position - b.position);
  const finished = rows.filter((r) => r.status === "done" || r.status === "rejected" || r.status === "canceled");
  const approvedIds = queue.filter((r) => r.status === "approved").map((r) => r.id);

  const sourceCounts = (Object.keys(sources) as RequestSource[]).map((source) => ({
    source,
    pending: pending.filter((row) => row.source === source).length,
    approved: queue.filter((row) => row.source === source && row.status === "approved").length,
  })).filter((item) => item.pending || item.approved);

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
    // Reserve the tab during the click. Waiting for the DB write first can trigger popup blocking.
    const tab = soopActive ? window.open("about:blank", "_blank") : null;
    if (soopActive && !tab) {
      notify("SOOP 연결을 유지하려면 팝업을 허용한 뒤 다시 재생해 주세요.", "error");
      return;
    }
    if (tab) tab.opener = null;
    let started = false;
    await act(async () => {
      await repo.startPlaying(ownerId, r.id);
      started = true;
    });
    // 기존 노래 부르기 화면을 그대로 연다 (신청 id 는 오버레이에 신청자 이름을 보여주는 데만 쓰인다)
    if (!started) tab?.close();
    else if (!tab) navigate(songPath(r));
    else if (!tab.closed) tab.location.replace(songPath(r));
    else notify("재생 화면을 닫았어요. 대기열에서 다시 열 수 있어요.");
  }

  const dirty = settings && draft && (settings.accepting !== draft.accepting || settings.maxQueue !== draft.maxQueue || settings.perUserMax !== draft.perUserMax);
  const url = `${window.location.origin}/books/${ownerId}/request`;
  const obsUrl = ownerId ? buildQueueOverlayUrl(window.location.origin, ownerId, qo) : "";
  const muted = { color: "var(--book-chrome-muted, rgba(255,255,255,0.55))" } as const;
  const box = { backgroundColor: "var(--book-chrome-surface, rgba(255,255,255,0.05))", borderColor: "var(--book-chrome-border, rgba(255,255,255,0.12))" } as const;
  const smallBtn = "inline-flex items-center gap-1 rounded-lg border px-2.5 min-h-[36px] text-[12.5px] disabled:opacity-40";

  const Row = ({ r, children }: { r: SongRequest; children: React.ReactNode }) => (
    <li className="rounded-xl border px-3 py-2.5 flex flex-wrap items-center gap-2" style={box} data-testid="request-row" data-status={r.status}>
      <div className="min-w-0 flex-1 basis-48">
        <div className="text-[14px] font-medium truncate">{r.title}</div>
        <div className="text-[12px] truncate" style={muted}>{r.artist} · {sources[r.source]} · {r.requesterName}</div>
      </div>
      <div className="flex flex-wrap items-center gap-1.5">{children}</div>
    </li>
  );

  return (
    <div className="book-focus max-w-md lg:max-w-3xl mx-auto pb-16 min-h-screen px-5 pt-5" style={bookStyle} data-testid="request-queue-page">
      <button onClick={() => navigate(`/books/${ownerId}`)} className="inline-flex items-center gap-1 text-[13px] mb-3" style={muted}>
        <ChevronLeft className="h-4 w-4" /> 노래책
      </button>
      <div className="flex items-center justify-between gap-2 mb-4">
        <h1 className="text-xl font-semibold">신청곡 대기열</h1>
        <button type="button" onClick={() => void act(async () => undefined)} disabled={busy} className={smallBtn} style={box} aria-label="새로고침">
          <RefreshCw className="h-3.5 w-3.5" /> 새로고침
        </button>
      </div>

      <section className="rounded-xl border px-4 py-3 mb-4 text-[13px]" style={box} aria-label="방송 현황" data-testid="broadcast-summary">
        <div className="grid sm:grid-cols-2 gap-x-4 gap-y-1.5">
          <div data-testid="sum-current"><span style={muted}>현재 곡 </span>{nowPlaying ? <strong>▶ {nowPlaying.title} <span className="font-normal" style={muted}>· 🙋 {nowPlaying.requesterName}</span></strong> : <span style={muted}>재생 중인 신청곡 없음</span>}</div>
          <div data-testid="sum-next"><span style={muted}>다음 곡 </span>{nextUp ? <strong>{nextUp.title} <span className="font-normal" style={muted}>· 🙋 {nextUp.requesterName}</span></strong> : <span style={muted}>없음</span>}</div>
          <div data-testid="sum-pending"><span style={muted}>확인 대기 </span><strong>{pending.length}건</strong> <span style={muted}>· 재생 대기 {approvedIds.length}곡 · 전체 접수 </span><strong>{settings ? (settings.accepting ? "켜짐" : "꺼짐") : "-"}</strong></div>
          <div data-testid="sum-obs">
            <span style={muted}>OBS 대기열 반영 </span>
            {obsState === "synced" && <strong style={{ color: "#22c55e" }}>서버 공개 대기열과 일치</strong>}
            {obsState === "pending" && <strong style={{ color: "#f59e0b" }}>반영 대기 중 (몇 초 내 갱신)</strong>}
            {obsState === "unknown" && <strong style={{ color: "#f59e0b" }}>확인하지 못했어요</strong>}
          </div>
        </div>
        {sourceCounts.length > 0 && (
          <ul aria-label="신청 경로별 현황" className="flex flex-wrap gap-2 mt-3 mb-2 text-xs tabular-nums">
            {sourceCounts.map((item) => (
              <li key={item.source} className="rounded-lg border px-2.5 py-1.5" style={box}>
                <strong>{sources[item.source]}</strong> · 확인 대기 {item.pending}건 · 재생 대기 {item.approved}곡
              </li>
            ))}
          </ul>
        )}
        <div className="text-[11.5px] mt-1.5" style={muted} data-testid="sum-note">
          마지막 갱신 {updatedText}{error ? " · 연결 실패 — 마지막으로 받은 목록을 보여 주는 중이에요" : ""}. OBS 브라우저 소스가 지금 열려 있는지는 이 화면에서 알 수 없어요 (서버가 OBS에 줄 대기열과 같은지만 확인해요).
        </div>
      </section>

      {ownerId && settings && (
        <div className="grid gap-3 mb-4 empty:hidden grid-cols-[repeat(auto-fit,minmax(min(100%,18rem),1fr))]"
          role="group" aria-label="방송 채팅 연결 현황">
          <ChzzkRequests settingsDirty={Boolean(dirty) || busy} soopActive={soopActive}
            key={`chzzk-${ownerId}`} bookId={ownerId} accepting={settings.accepting} />
          <SoopRequests key={`soop-${ownerId}`} bookId={ownerId} accepting={settings.accepting} onActive={setSoopActive} />
        </div>
      )}

      {error && (
        <div role="alert" className="rounded-xl border px-4 py-3 text-[13px] mb-4" style={{ ...box, color: "#f87171" }} data-testid="request-error">
          {error}
        </div>
      )}

      <section className="rounded-xl border p-4 mb-6" style={box} aria-labelledby="req-set">
        <h2 id="req-set" className="text-[14px] font-semibold mb-3">접수 설정</h2>
        <label className="flex items-center gap-2 text-[14px] min-h-[40px]">
          <input
            type="checkbox"
            data-testid="accepting-toggle"
            checked={draft?.accepting ?? false}
            disabled={!draft}
            onChange={(e) => setDraft((d) => (d ? { ...d, accepting: e.target.checked } : d))}
            className="h-4 w-4 accent-[var(--book-accent,#fbbf24)]"
          />
          시청자 신청곡 받기 (꺼져 있으면 신청할 수 없어요)
        </label>
        <div className="grid grid-cols-2 gap-3 mt-2">
          <label className="text-[12px]" style={muted}>
            대기열 최대 곡 수
            <input type="number" min={1} max={200} data-testid="max-queue" value={draft?.maxQueue ?? 30} onChange={(e) => setDraft((d) => (d ? { ...d, maxQueue: Number(e.target.value) } : d))} className="book-input w-full mt-1 rounded-lg border px-3 py-2 text-[13px] outline-none" style={{ ...box, color: "var(--book-text,#fff)" }} />
          </label>
          <label className="text-[12px]" style={muted}>
            1인당 동시 신청 수
            <input type="number" min={1} max={10} data-testid="per-user-max" value={draft?.perUserMax ?? 2} onChange={(e) => setDraft((d) => (d ? { ...d, perUserMax: Number(e.target.value) } : d))} className="book-input w-full mt-1 rounded-lg border px-3 py-2 text-[13px] outline-none" style={{ ...box, color: "var(--book-text,#fff)" }} />
          </label>
        </div>
        <div className="flex flex-wrap items-center gap-2 mt-3">
          <button
            type="button"
            data-testid="save-settings"
            disabled={!dirty || busy}
            onClick={() => ownerId && draft && void act(async () => { const n = normalizeSettings(draft); await repo.saveSettings(ownerId, n); setDraft(n); }, "접수 설정을 저장했어요.")}
            className="rounded-lg px-3 min-h-[40px] text-[13px] font-semibold disabled:opacity-40"
            style={{ backgroundColor: "var(--book-accent,#fbbf24)", color: "#14161F" }}
          >
            설정 저장
          </button>
          {dirty && <span className="text-xs font-medium" role="status">저장하면 새 설정이 적용돼요.</span>}
          <span className="text-[12px]" style={muted}>같은 곡 중복·도배(20초 간격, 1시간 10회)는 서버가 자동으로 막아요.</span>
        </div>
        <div className="mt-4 flex flex-wrap items-center gap-2">
          <input readOnly aria-label="시청자 신청 주소" data-testid="request-url" value={url} onFocus={(e) => e.currentTarget.select()} className="book-input flex-1 min-w-[12rem] rounded-lg border px-3 py-2 text-[12.5px] outline-none" style={{ ...box, color: "var(--book-text,#fff)" }} />
          <button
            type="button"
            className={smallBtn}
            style={box}
            onClick={async () => {
              try { await navigator.clipboard.writeText(url); setCopied(true); window.setTimeout(() => setCopied(false), 1500); } catch { notify("복사하지 못했어요. 주소를 직접 선택해서 복사해주세요.", "error"); }
            }}
          >
            {copied ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />} {copied ? "복사됨" : "주소 복사"}
          </button>
        </div>
        <p className="text-[11.5px] mt-1.5" style={muted}>이 주소를 방송 설명란/채팅 공지에 올리세요. 시청자는 로그인 없이 신청할 수 있어요.</p>
      </section>

      <section className="rounded-xl border px-4 py-3 mb-6" style={box} aria-labelledby="req-obs" data-testid="obs-queue-section">
        <h2 id="req-obs" className="text-[13.5px] font-semibold mb-1">OBS 대기열 화면 주소</h2>
        <p className="text-[11.5px] mb-2" style={muted}>OBS → 소스 추가 → 브라우저에 붙여넣으세요. 로그인/비밀키 없이 승인된 곡의 제목·가수·신청자 이름만 보여요. 승인/완료하면 몇 초 안에 바뀌어요.</p>
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 mb-2 text-[12px]">
          <label className="block" style={muted}>대기 곡 수
            <input type="number" min={1} max={12} data-testid="qo-n" value={qo.n} onChange={(e) => setQo((v) => ({ ...v, n: Math.min(12, Math.max(1, Number(e.target.value) || 1)) }))} className="book-input w-full mt-1 rounded-lg border px-2 py-1.5 text-[13px] outline-none" style={{ ...box, color: "var(--book-text,#fff)" }} />
          </label>
          <label className="block" style={muted}>글자 크기
            <input type="number" min={12} max={96} data-testid="qo-fs" value={qo.fs} onChange={(e) => setQo((v) => ({ ...v, fs: Math.min(96, Math.max(12, Number(e.target.value) || 12)) }))} className="book-input w-full mt-1 rounded-lg border px-2 py-1.5 text-[13px] outline-none" style={{ ...box, color: "var(--book-text,#fff)" }} />
          </label>
          <label className="block" style={muted}>정렬
            <select data-testid="qo-align" value={qo.align} onChange={(e) => setQo((v) => ({ ...v, align: e.target.value as QueueOverlaySettings["align"] }))} className="book-input w-full mt-1 rounded-lg border px-2 py-1.5 text-[13px] outline-none" style={{ ...box, color: "var(--book-text,#fff)" }}>
              <option value="left">왼쪽</option><option value="center">가운데</option><option value="right">오른쪽</option>
            </select>
          </label>
          <label className="block" style={muted}>배경 불투명도 %
            <input type="number" min={0} max={100} data-testid="qo-bg" value={qo.bg} onChange={(e) => setQo((v) => ({ ...v, bg: Math.min(100, Math.max(0, Number(e.target.value) || 0)) }))} className="book-input w-full mt-1 rounded-lg border px-2 py-1.5 text-[13px] outline-none" style={{ ...box, color: "var(--book-text,#fff)" }} />
          </label>
        </div>
        <div className="flex flex-wrap gap-2">
          <input readOnly aria-label="OBS 대기열 주소" data-testid="obs-queue-url" value={obsUrl} onFocus={(e) => e.currentTarget.select()} className="book-input flex-1 min-w-[12rem] rounded-lg border px-3 py-2 text-[12.5px] outline-none" style={{ ...box, color: "var(--book-text,#fff)" }} />
          <button type="button" className={smallBtn} style={box} onClick={async () => { try { await navigator.clipboard.writeText(obsUrl); setQoCopied(true); window.setTimeout(() => setQoCopied(false), 1500); } catch { notify("복사하지 못했어요. 주소를 직접 선택해서 복사해주세요.", "error"); } }}>
            {qoCopied ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />} {qoCopied ? "복사됨" : "주소 복사"}
          </button>
          <a href={obsUrl} target="_blank" rel="noreferrer" className={smallBtn} style={box} data-testid="obs-queue-open">미리보기 열기</a>
          <button type="button" className={smallBtn} style={box} data-testid="to-studio" onClick={() => navigate(`/books/${ownerId}/overlay-studio`)}>Overlay Studio 에서 꾸미기</button>
        </div>
      </section>

      <section className="mb-6" aria-labelledby="req-pending">
        <h2 id="req-pending" className="text-[14px] font-semibold mb-2">확인 대기 <span style={muted}>({pending.length})</span></h2>
        {pending.length === 0 && <p className="text-[13px]" style={muted} data-testid="pending-empty">새 신청이 없어요.</p>}
        <ul className="flex flex-col gap-2" data-testid="pending-list">
          {pending.map((r) => (
            <Row key={r.id} r={r}>
              <button type="button" data-testid="approve" disabled={busy} onClick={() => setStatus(r, "approved")} className={smallBtn} style={{ ...box, color: "#22c55e" }}><Check className="h-3.5 w-3.5" /> 승인</button>
              <button type="button" data-testid="reject" disabled={busy} onClick={() => setStatus(r, "rejected")} className={smallBtn} style={{ ...box, color: "#f87171" }}><X className="h-3.5 w-3.5" /> 거절</button>
            </Row>
          ))}
        </ul>
      </section>

      <section className="mb-6" aria-labelledby="req-queue">
        <h2 id="req-queue" className="text-[14px] font-semibold mb-2">대기열 <span style={muted}>({queue.length})</span></h2>
        {queue.length === 0 && <p className="text-[13px]" style={muted}>승인한 곡이 여기에 쌓여요.</p>}
        <ol className="flex flex-col gap-2" data-testid="queue-list">
          {queue.map((r) => {
            const i = approvedIds.indexOf(r.id);
            return (
              <Row key={r.id} r={r}>
                {r.status === "playing" ? (
                  <>
                    <span className="text-[12px] font-semibold" style={{ color: "var(--book-accent,#fbbf24)" }}>▶ 재생 중</span>
                    {r.songId && <Link className={smallBtn} style={box} to={songPath(r)}
                      target={soopActive ? "_blank" : undefined} rel="noopener">
                      {soopActive ? "새 탭에서 열기" : "화면 열기"}
                    </Link>}
                    <button type="button" data-testid="finish" disabled={busy} onClick={() => setStatus(r, "done")} className={smallBtn} style={box}><Check className="h-3.5 w-3.5" /> 완료</button>
                    <button type="button" data-testid="skip" disabled={busy || !ownerId} title="대기열 맨 뒤로 보내요" onClick={() => ownerId && void act(() => repo.skip(ownerId, r.id), "맨 뒤로 보냈어요.")} className={smallBtn} style={box}><SkipForward className="h-3.5 w-3.5" /> 건너뛰기</button>
                    <button type="button" data-testid="cancel" disabled={busy} onClick={() => setStatus(r, "canceled")} className={smallBtn} style={{ ...box, color: "#f87171" }}><X className="h-3.5 w-3.5" /> 취소</button>
                  </>
                ) : (
                  <>
                    <button type="button" data-testid="move-up" aria-label="위로" disabled={busy || i <= 0} onClick={() => void act(() => repo.reorder(moveInOrder(approvedIds, r.id, -1)))} className={smallBtn} style={box}><ArrowUp className="h-3.5 w-3.5" /></button>
                    <button type="button" data-testid="move-down" aria-label="아래로" disabled={busy || i < 0 || i >= approvedIds.length - 1} onClick={() => void act(() => repo.reorder(moveInOrder(approvedIds, r.id, 1)))} className={smallBtn} style={box}><ArrowDown className="h-3.5 w-3.5" /></button>
                    <button type="button" data-testid="play" disabled={busy || !r.songId} title={r.songId ? "" : "노래책에서 삭제된 곡이에요"} onClick={() => void play(r)} className={smallBtn} style={{ ...box, color: "var(--book-accent,#fbbf24)" }}><Play className="h-3.5 w-3.5" /> {soopActive ? "새 탭에서 재생" : "재생"}</button>
                    <button type="button" data-testid="skip" disabled={busy || !ownerId || i >= approvedIds.length - 1} title="대기열 맨 뒤로 보내요" onClick={() => ownerId && void act(() => repo.skip(ownerId, r.id), "맨 뒤로 보냈어요.")} className={smallBtn} style={box}><SkipForward className="h-3.5 w-3.5" /> 건너뛰기</button>
                    <button type="button" data-testid="remove" disabled={busy} onClick={() => setStatus(r, "canceled")} className={smallBtn} style={{ ...box, color: "#f87171" }}><X className="h-3.5 w-3.5" /> 취소</button>
                  </>
                )}
              </Row>
            );
          })}
        </ol>
      </section>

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
  );
}
