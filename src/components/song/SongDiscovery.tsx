import { useEffect, useMemo, useState } from "react";
import { Disc3 } from "lucide-react";
import type { Song } from "../../types/song";
import { buildPreview, type CandidatePreview } from "../../lyrics/apply";
import { isAutoLyricsEnabled } from "../../lyrics/cache";
import { searchRankedDetailed } from "../../lyrics/pipeline";
import { lrclibLimiter } from "../../lyrics/requestLimiter";
import { LrclibProvider } from "../../lyrics/providers/lrclib";
import { discoveryTitles, lookupIdentity, songChoices, type SongChoice } from "../../lyrics/songDiscovery";
import type { LyricsCandidate } from "../../lyrics/types";
import { hasLyricsVersion } from "../../lyrics/versions";
import { usePronDraft } from "../../hooks/usePronDraft";
import { formatLyricsWithTracks } from "../../utils/lyrics";

const provider = new LrclibProvider(undefined, undefined, lrclibLimiter);
const action = "rounded-lg bg-amber-200 px-3 py-2 text-sm font-semibold text-slate-950 disabled:opacity-50";

export function SongDiscovery({ title, artist, songs, onPick }: {
  title: string; artist: string; songs: Song[]; onPick: (choice: SongChoice) => void;
}) {
  const [enabled, enable] = useState(isAutoLyricsEnabled);
  const [records, setRecords] = useState<LyricsCandidate[]>();
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    if (!enabled) return;
    const controller = new AbortController();
    const timer = setTimeout(async () => {
      const found: LyricsCandidate[] = [];
      try {
        for (const text of discoveryTitles(title)) {
          found.push(...await provider.search(text, "", controller.signal));
          if (controller.signal.aborted) return;
        }
      } catch {
        if (!controller.signal.aborted) setFailed(true);
      }
      if (!controller.signal.aborted) setRecords(found);
    }, 750);
    return () => { clearTimeout(timer); controller.abort(); };
  }, [enabled, title]);
  const options = useMemo(() => songChoices(title, artist, songs, records ?? []), [title, artist, songs, records]);
  return <div className="mt-4 rounded-xl bg-white/[.045] p-3 text-sm">
    <div className="flex items-center justify-between gap-2">
      <strong>어떤 곡인가요?</strong>
      <span className="text-xs text-slate-300" role="status">
        {failed ? "일부 검색 실패" : !enabled ? "자동 검색 꺼짐" : !records ? "제목으로 찾는 중…" : `후보 ${options.length}개`}
      </span>
    </div>
    <p className="my-2 text-xs leading-relaxed text-slate-300">
      {enabled ? "입력한 제목과 알려진 원제로 LRCLIB에서 검색해요. " : ""}
      곡을 고르면 가사와 YouTube 반주를 찾아요. 원하는 곡이 없으면 가수를 직접 입력하세요.
    </p>
    {!enabled && <button type="button" className="mb-2 underline" onClick={() => enable(true)}>이 제목으로 LRCLIB 검색</button>}
    <div className="grid max-h-64 gap-1.5 overflow-auto">
      {options.map(c => <button type="button" key={JSON.stringify([c.title, c.artist])} onClick={() => onPick(c)}
        className="flex items-center gap-3 rounded-lg border border-white/10 bg-black/20 p-3 text-left hover:border-amber-200/60 focus-visible:outline-amber-200">
        <Disc3 aria-hidden className="size-8 shrink-0 text-amber-200"/>
        <span className="min-w-0 flex-1 break-words">
          <strong>{c.title}</strong>{c.alternate && c.alternate !== c.title && <span> · {c.alternate}</span>}
          <span className="block text-slate-200">{c.artist}{c.album && ` · ${c.album}`}</span>
        </span>
        <span className="text-right text-xs text-amber-200">{hasLyricsVersion(c.title) ? "다른 버전" : c.source}<br/>선택 →</span>
      </button>)}
    </div>
  </div>;
}

export function DiscoveryLyrics({ choice, onFill }: { choice: SongChoice; onFill: (text: string) => void }) {
  const [rows, setRows] = useState<CandidatePreview[]>();
  const [failed, setFailed] = useState(false);
  const [index, setIndex] = useState(0);
  const [include, setInclude] = useState(false);
  useEffect(() => {
    const controller = new AbortController();
    const identity = lookupIdentity(choice);
    searchRankedDetailed({
      songId: "draft", title: choice.title, artist: choice.artist, ownLyrics: "",
      titleAliases: identity.titles.slice(1), artistAliases: identity.artists,
    }, provider, { signal: controller.signal }).then(({ candidates, diagnostics }) => {
      if (controller.signal.aborted) return;
      const matches = candidates.filter(identity.accepts).map(c => buildPreview(c)).filter(p => p.lineCount)
        .sort((a, b) => Number(b.synced) - Number(a.synced));
      setRows(matches);
      setFailed(Boolean(diagnostics.failures));
    }).catch(() => { if (!controller.signal.aborted) setFailed(true); });
    return () => controller.abort();
  }, [choice]);
  const preview = rows?.[index];
  const pron = usePronDraft(preview?.lines.map(line => line.text) ?? [], include);
  if (!preview) return <p className="editor-hint" role="status">{failed ? "가사 조회를 완료하지 못했어요." :
    rows ? "같은 가수와 버전의 가사를 찾지 못했어요." : "가사 후보를 찾고 있어요…"}</p>;
  return <div className="mb-3 rounded-xl bg-white/5 p-3 text-sm">
    <select aria-label="가사 후보" className="w-full rounded-lg bg-slate-900 p-2" value={index}
      onChange={e => { setIndex(Number(e.target.value)); setInclude(false); }}>
      {rows.map((r, i) => <option key={r.id} value={i}>{i+1}. {r.synced ? "싱크 있음" : "일반 가사"} · {r.title} · {r.album || r.artist} · {r.lineCount}줄</option>)}
    </select>
    <div className="my-3 max-h-40 overflow-auto whitespace-pre-wrap">{preview.lines.map((line, i) =>
      <div key={i}>{line.text}{include && pron.prons[i] && <div className="text-amber-200">{pron.prons[i]}</div>}</div>)}</div>
    {pron.enabled && <label className="mb-3 flex items-center gap-2">
      <input type="checkbox" checked={include} onChange={e => setInclude(e.target.checked)}/>
      {include && pron.loading ? "발음 생성 중…" : "한글 발음 초안 포함"}
    </label>}
    {include && pron.warnings.map(w => <p key={w}>{w}</p>)}
    <button type="button" className={action} disabled={include && pron.loading}
      onClick={() => onFill(include ? formatLyricsWithTracks(preview.lines.map((line, i) => ({ ...line, pron: pron.prons[i] }))) : preview.replaceText)}>이 가사로 채우기</button>
    <span className="ml-2 text-xs text-slate-300">LRCLIB · 저장 전 수정 가능</span>
  </div>;
}
