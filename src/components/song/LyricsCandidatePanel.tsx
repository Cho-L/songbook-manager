import { ChevronDown, AudioLines, TriangleAlert } from "lucide-react";
import { compareLyrics, hasUsableSync } from "../../lyrics/changeSummary";
import { useId, useMemo, useState } from "react";
import { Link, useParams } from "react-router-dom";
import type { useAutoLyrics } from "../../hooks/useAutoLyrics";
import { textForApply, type ApplyMode } from "../../lyrics/apply";
import { formatLyricsWithTracks, hasLyricTracks } from "../../utils/lyrics";
import type { CandidatePreview } from "../../lyrics/apply";
import { usePronDraft } from "../../hooks/usePronDraft";
import { formatTimestamp } from "../../lyrics/lrc";
import { isSavablePron } from "../../lyrics/pronunciation";
import { LEVEL_LABEL } from "../../lyrics/matching";

type Auto = ReturnType<typeof useAutoLyrics>;

const btn = "rounded-lg border px-3 min-h-[36px] text-[12.5px] transition-[filter] hover:brightness-125 active:brightness-95 disabled:opacity-40";
const btnStyle = { borderColor: "rgba(128,128,128,0.35)", backgroundColor: "rgba(128,128,128,0.12)", color: "inherit" } as const;
function mmss(duration: number): string {
  const seconds = Math.round(duration);
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;
}

/**
 * 후보 목록 → 전체 가사 미리보기 → 적용.
 * 미리보기는 후보 검색 때 이미 받은 가사 본문을 그대로 쓴다(추가 요청 없음). 저장은 관리자만 할 수 있다.
 */
export function LyricsCandidatePanel({ auto, mrDuration, ids }: { auto: Auto; mrDuration: number; ids?: string[] }) {
  const { ownerId } = useParams();
  const [openId, setOpenId] = useState<string | null>(null);

  const [syncOnly, setSyncOnly] = useState(false);
  const synced = useMemo(() => new Set(auto.candidates.filter(c => hasUsableSync(c.syncedLyrics)).map(c => c.id)), [auto.candidates]);
  const list = ids ? auto.candidates.filter((c) => ids.includes(c.id)) : auto.candidates.slice(0, 8);
  if (list.length === 0) {
    return (
      <div className="mt-2 text-[12px] opacity-70" data-testid="cand-empty">
        {auto.listing ? "후보를 불러오는 중이에요..." : (
          <button type="button" className={btn} style={btnStyle} onClick={() => void auto.loadCandidates()} data-testid="cand-load">
            후보 불러오기
          </button>
        )}
      </div>
    );
  }
  const syncCount = list.filter(c => synced.has(c.id)).length;
  const filtered = syncOnly && syncCount > 0 && syncCount < list.length;
  const preview = openId ? auto.previewOf(openId, mrDuration || undefined) : null;

  return (
    <div className="lyric-results" data-testid="cand-panel">
      <div className="lyric-filter">
        <strong>가사 후보 {list.length}개</strong>
        {syncCount > 0 && syncCount < list.length && <button type="button" aria-pressed={filtered} onClick={() => setSyncOnly(!filtered)}>
          <AudioLines size={15}/>싱크만 보기 · {syncCount}
        </button>}
      </div>
      <ul className="flex flex-col gap-1.5" aria-label="가사 후보">
        {list.map((c) => (
          <li key={c.id} hidden={filtered && !synced.has(c.id)}>
            <button
              type="button"
              className="lyric-choice"
              aria-expanded={openId === c.id}
              data-testid="cand-item"
              onClick={() => {
                setOpenId(openId === c.id ? null : c.id);
              }}
            >
              <span className="lyric-choice-heading">
                <strong>{c.title}</strong>
                <span data-sync={synced.has(c.id)}>{synced.has(c.id) ? "싱크 있음" : "가사만"}</span>
                <ChevronDown size={17}/>
              </span>
              <span className="lyric-choice-info">{[c.artist || "가수 미상", c.album?.trim(), c.duration ? mmss(c.duration) : ""].filter(Boolean).join(" · ")}</span>
              <span className="block text-[11.5px] opacity-70" data-testid="cand-evidence" data-level={c.evidence?.level}>
                {c.evidence ? `${c.evidence.label} · ${c.confirmationOnly ? "직접 확인 필요" : LEVEL_LABEL[c.evidence.level]}` : ""}
              </span>
            </button>
            {openId === c.id && preview && auto.canRemember(c) && (
              <div className="mt-2 flex flex-wrap items-center gap-2 text-xs">
                <button type="button" className={btn} style={btnStyle} data-testid="remember-title"
                  onClick={() => auto.changeTitleMemory(c)}>‘{c.title}’ 원제로 기억</button>
                <span>같은 곡일 때만 눌러 주세요. 이 브라우저에서 이 노래책의 다음 검색에 사용해요.</span>
              </div>
            )}
            {openId === c.id && preview && <CandidateDetail key={c.id} auto={auto} preview={preview} candId={c.id} mrDuration={mrDuration} ownerId={ownerId} />}
          </li>
        ))}
      </ul>
      {auto.applyMsg && (
        <div role="status" data-testid="cand-msg" data-kind={auto.applyMsg.kind} className={`mt-2 text-[12.5px] ${auto.applyMsg.kind === "error" ? "text-red-400" : "opacity-80"}`}>
          {auto.applyMsg.text}
          {auto.applyMsg.kind === "ok" && auto.hasBackup && auto.canSave && (
            <button type="button" className="ml-2 underline" data-testid="cand-undo" onClick={() => void auto.undoApply()}>
              되돌리기
            </button>
          )}
        </div>
      )}
    </div>
  );
}

function CandidateDetail({ auto, preview, candId, mrDuration, ownerId }: { auto: Auto; preview: CandidatePreview; candId: string; mrDuration: number; ownerId?: string }) {
  const group = useId();
  const [selection, setSelection] = useState<ApplyMode>(() =>
    auto.canSave && preview.alignedText && hasLyricTracks(auto.rawSong?.lyrics) ? "align" : "replace");
  const mode = auto.canSave && selection === "align" && preview.alignedText ? "align" : "replace";
  const [confirmed, setConfirmed] = useState<string | null>(null);
  const [includePron, setIncludePron] = useState(true);
  const [saving, setSaving] = useState(false);
  const own = auto.rawSong?.lyrics ?? "";
  const evidence = auto.candidates.find((x) => x.id === candId)?.evidence;
  const texts = preview.lines.map((l) => l.text);
  const pron = usePronDraft(texts, auto.canSave && mode === "replace" && includePron);
  const withPron = auto.canSave && pron.enabled && mode === "replace" && includePron;

  const generating = withPron && pron.loading;
  const override = withPron && !generating && pron.prons.some(Boolean)
    ? formatLyricsWithTracks(preview.lines.map((line, i) => ({ ...line, pron: pron.prons[i] || undefined })))
    : undefined;
  const proposed = override ?? textForApply(preview, mode) ?? "";
  const comparison = useMemo(() => compareLyrics(own, proposed), [own, proposed]);
  const snapshot = JSON.stringify([own, mode, proposed]);
  const confirming = confirmed === snapshot && !generating;
  function changeMode(next: ApplyMode) {
    setConfirmed(null);
    setSelection(next);
  }
  const disabled = auto.applying || saving || generating || !comparison.result.원문;

  async function doApply(): Promise<void> {
    if (disabled) return;
    setSaving(true);
    try {
      await auto.applyCandidate(candId, mode, override);
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="mt-1 rounded-lg border p-3" style={{ borderColor: "rgba(128,128,128,0.35)" }} data-testid="cand-preview">
      <div className="text-[12px] opacity-75 mt-0.5" data-testid="cand-meta">
        출처 {preview.source} · {preview.synced ? "싱크 있음" : "싱크 없음"} · {preview.lineCount}줄
        {preview.duration ? ` · 후보 길이 ${mmss(preview.duration)}` : ""}
        {mrDuration ? ` · MR ${mmss(mrDuration)}` : ""}
        {preview.durationDiff !== undefined ? ` · 길이 차이 ${preview.durationDiff > 0 ? "+" : ""}${Math.round(preview.durationDiff)}초` : ""}
        {preview.lastTime !== undefined ? ` · 마지막 줄 ${mmss(preview.lastTime)}` : ""}
      </div>
      {evidence && (
        <div className="text-[12px] opacity-75 mt-0.5" data-testid="cand-evidence-detail">
          일치 근거: {evidence.label}
          {evidence.notes.map((n) => ` · ${n}`).join("")}
        </div>
      )}
      {preview.warnings.map((w, i) => (
        <div key={i} className="lyric-caution" data-testid="cand-warning">⚠ {w}</div>
      ))}
      {auto.canSave && own && preview.alignedText && (
        <div className="lyric-modes" role="radiogroup" aria-label="적용 방식">
          <label className="flex items-center gap-2 cursor-pointer">
            <input type="radio" name={group} checked={mode === "replace"} onChange={() => changeMode("replace")} /> 찾은 가사로 교체
          </label>
          <label className="flex items-center gap-2 cursor-pointer">
            <input type="radio" name={group} checked={mode === "align"} onChange={() => changeMode("align")} data-testid="mode-align" />
            내가 저장한 가사 유지 + 시간만 입히기 ({Math.round((preview.alignedCoverage ?? 0) * 100)}% 일치)
          </label>
        </div>
      )}

      {auto.canSave && pron.enabled && mode === "replace" && (
        <div className="mt-2 text-[12.5px]" data-testid="cand-pron">
          <label className="flex items-center gap-2 cursor-pointer">
            <input type="checkbox" checked={includePron} onChange={(e) => { setConfirmed(null); setIncludePron(e.target.checked); }} data-testid="cand-pron-toggle" /> 한글 발음도 함께 저장
          </label>
          {includePron && (
            <div className="opacity-75 mt-0.5" data-testid="cand-pron-status" data-state={pron.loading ? "loading" : "done"}>
              {pron.loading
                ? (pron.stage || "한글 발음을 만드는 중이에요...")
                : `발음 ${pron.counts.ok}줄${pron.counts.review > 0 ? ` · 확인 필요 ${pron.counts.review}줄` : ""}${pron.counts.failed > 0 ? ` · 변환 못 한 ${pron.counts.failed}줄은 발음 없이 저장돼요` : ""}`}
            </div>
          )}
          {includePron && pron.warnings.map((w, i) => (
            <div key={i} className="lyric-caution" data-testid="cand-pron-warning">
              ⚠ {w}{" "}
              <button type="button" className="underline" onClick={() => void pron.regenerate()} disabled={pron.loading} data-testid="cand-pron-retry">
                다시 시도
              </button>
            </div>
          ))}
        </div>
      )}
      {auto.canSave && own.trim() && (
        <section className="lyric-compare" aria-label="저장 전 비교">
          <div className="lyric-compare-title"><strong>저장 전 비교</strong><span>현재 → 저장 후 · 줄 수</span></div>
          <dl>{(["원문", "싱크", "발음", "번역"] as const).map(key => (
            <div key={key}><dt>{key}</dt><dd>{comparison.saved[key]} → <b>{generating && key === "발음" ? "…" : comparison.result[key]}</b></dd></div>
          ))}</dl>
          {!generating && comparison.warnings.length > 0 && <p className="lyric-caution" role="status">
            <TriangleAlert size={17}/>{comparison.warnings.join(" ")}
          </p>}
          <details><summary>현재 저장된 가사 보기</summary><pre>{own}</pre></details>
        </section>
      )}
      {!preview.lineCount && <p role="status">사용할 수 있는 가사가 없어요. 다른 후보를 선택해 주세요.</p>}
      <div className="lyric-preview-title">{mode === "align" ? "시간을 입힌 가사" : "검색한 가사"}</div>
      <div className="lyric-lines" data-testid="cand-lines" tabIndex={0}>
        {(mode === "align" ? comparison.after : preview.lines).map((l, i) => {
          const r = withPron ? pron.rows[i] : undefined;
          const showInput = r && (r.lang === "ja" || r.lang === "en") && l.text.trim() !== "";
          const ok = r ? isSavablePron(r.pron) : true;
          return (
            <div key={i} className="flex gap-2">
              <span className="shrink-0 w-[58px] opacity-50 font-mono text-[11.5px]">{l.time !== null ? formatTimestamp(l.time).slice(0, 8) : ""}</span>
              <span className="min-w-0 flex-1">
                <span className="break-words block">{l.text || " "}</span>
                {mode === "align" && comparison.after[i]?.pron && <span className="block">발음 · {comparison.after[i].pron}</span>}
                {mode === "align" && comparison.after[i]?.trans && <span className="block">번역 · {comparison.after[i].trans}</span>}
                {r && showInput && (
                  <span className="flex items-center gap-1.5">
                    <input
                      aria-label={`${i + 1}번째 줄 발음`}
                      data-testid="cand-pron-input"
                      data-status={ok ? r.status : "failed"}
                      className="flex-1 min-w-0 rounded border px-1.5 min-h-[28px] text-[12px] bg-transparent"
                      style={{ borderColor: "rgba(128,128,128,0.3)" }}
                      value={r.pron}
                      placeholder={ok ? "" : "직접 입력 (비우면 이 줄은 발음 없이 저장)"}
                      onChange={(e) => { setConfirmed(null); pron.edit(i, e.target.value); }}
                    />
                    {(!ok || r.status === "review") && (
                      <span className="max-w-[42%] text-xs font-semibold" title={r.notes.join(" / ")}>
                        {!ok ? `검토 필요${r.failed?.length ? ` · ${r.failed.join(", ")}` : ""}` : `확인${r.uncertain?.length ? ` · ${r.uncertain.join(", ")}` : ""}`}
                      </span>
                    )}
                  </span>
                )}
              </span>
            </div>
          );
        })}
      </div>

      {!preview.synced && (
        <p className="text-[12px] opacity-70 mt-2" data-testid="cand-nosync">
          이 가사에는 시간 정보가 없어요. 적용하면 가사만 보이고, 시간은 <Link className="underline" to={ownerId && auto.rawSong ? `/books/${ownerId}/songs/${auto.rawSong.id}/edit` : "#"}>곡 수정 화면</Link>에서 직접 [분:초] 태그로 맞출 수 있어요.
        </p>
      )}

      <div className="lyric-save">
        {auto.canSave && !confirming && (
          <button
            type="button"
            className={btn}
            disabled={disabled}
            data-testid="cand-apply"
            onClick={() => (own.trim() ? setConfirmed(snapshot) : void doApply())}
          >
            {generating ? "발음 만드는 중..." : mode === "align" ? "시간만 적용" : "이 가사 적용 (곡에 저장)"}
          </button>
        )}
        {auto.canSave && confirming && (
          <>
            <span className="basis-full text-sm" data-testid="cand-confirm-text">
              {mode === "align" ? "기존 가사에 일치하는 시간 정보를 적용할까요?" : "저장된 가사를 검색한 가사로 교체할까요?"} {comparison.warnings.join(" ")}
            </span>
            <button type="button" className={btn} disabled={disabled} data-testid="cand-confirm" onClick={() => void doApply().then(() => setConfirmed(null))}>
              {mode === "align" ? "시간만 저장" : "덮어쓰고 저장"}
            </button>
            <button type="button" className={btn} style={btnStyle} onClick={() => setConfirmed(null)}>
              취소
            </button>
          </>
        )}
        <button type="button" className={btn} style={btnStyle} disabled={saving || auto.applying || !preview.lineCount} onClick={() => void auto.choose(candId)} data-testid="cand-local">
          검색한 가사 임시 적용
        </button>
      </div>
    </div>
  );
}
