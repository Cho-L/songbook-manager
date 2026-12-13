import { ArrowDown, ArrowUp } from "lucide-react";
import type { OverlaySettings } from "../../types/overlay";
import { decodeTracks, encodeTracks, highlightedTrack, presetTracks, trackLabels, trackPresets, type TrackPreset, type TrackStyle } from "../../utils/lyricTracks";

interface Props {
  settings: OverlaySettings;
  onChange: (patch: Partial<OverlaySettings>) => void;
}

const presets = Object.keys(trackPresets) as TrackPreset[];
const field = "rounded-lg border border-white/20 bg-[#212330] px-2 py-2 text-sm text-white";

export function TrackControls({ settings, onChange }: Props) {
  const rows = decodeTracks(settings.lyricsTracks);
  const selected = rows ? presets.find((key) => encodeTracks(presetTracks(key)) === settings.lyricsTracks) ?? "custom" : "legacy";
  const update = (rows: TrackStyle[]) => onChange({ lyricsTracks: encodeTracks(rows) });
  function choose(value: string) {
    if (value === "legacy") onChange({ lyricsTracks: "" });
    else if (presets.includes(value as TrackPreset)) {
      onChange({ lyricsTracks: encodeTracks(presetTracks(value as TrackPreset)), lyricsMode: "current" });
    }
  }

  return (
    <div className="mt-3 space-y-3 rounded-xl border border-white/15 bg-[#171923] p-3 text-sm text-[#faf7ff]">
      <label className="block font-semibold">자막 구성
        <select aria-label="자막 구성" className={field + " mt-2 w-full font-normal"} value={selected} onChange={(e) => choose(e.target.value)}>
          <option value="legacy">기존 방식 · 원문 또는 발음 우선</option>
          {presets.map((key) => <option key={key} value={key}>{trackPresets[key][0]}</option>)}
          {selected === "custom" && <option value="custom">직접 설정</option>}
        </select>
      </label>
      {rows ? <>
        <p className="text-xs leading-relaxed text-[#d6d7e5]">위에서부터 표시할 순서예요. 크기는 현재 가사 기준이며, 공간이 부족하면 이전·다음 줄부터 숨겨요.</p>
        {rows.map((row, i) => {
          const label = trackLabels[row.id];
          const autoColor = settings.lyricAccent && row.id === highlightedTrack(rows) ? settings.accent : settings.textColor;
          const change = (patch: Partial<TrackStyle>) => update(rows.map((item) => item === row ? { ...item, ...patch } : item));
          const move = (j: number) => {
            const copy = [...rows];
            [copy[i], copy[j]] = [copy[j], copy[i]];
            update(copy);
          };
          return (
            <div key={row.id} className="border-t border-white/15 pt-2">
              <div className="flex items-center gap-1">
                <label className="mr-auto flex items-center gap-2 font-medium">
                  <input type="checkbox" checked={row.visible} className="size-4" disabled={row.visible && rows.filter((r) => r.visible).length === 1}
                    onChange={(e) => change({ visible: e.target.checked })} />{label}
                </label>
                <button type="button" className="rounded-lg p-2 hover:bg-white/10 disabled:opacity-30" aria-label={label + " 위로"} disabled={!i} onClick={() => move(i-1)}><ArrowUp size={17}/></button>
                <button type="button" className="rounded-lg p-2 hover:bg-white/10 disabled:opacity-30" aria-label={label + " 아래로"} disabled={i === rows.length-1} onClick={() => move(i+1)}><ArrowDown size={17}/></button>
              </div>
              {row.visible && <>
                <label className="my-2 flex items-center gap-2 text-xs">크기
                  <input aria-label={label + " 크기"} type="range" min="40" max="150" step="5" value={row.size} className="min-w-0 flex-1" onChange={(e) => change({ size: Number(e.target.value) })} />
                  <span className="w-10 text-right tabular-nums">{row.size}%</span>
                </label>
                <div className="flex flex-wrap items-center gap-2">
                  <select aria-label={label + " 굵기"} className={field} value={row.weight} onChange={(e) => change({ weight: Number(e.target.value) })}>
                    {[400,500,600,700,800,900].map((w) => <option value={w} key={w}>굵기 {w}</option>)}
                  </select>
                  <input aria-label={label + " 색상"} type="color" className="h-8 w-9 cursor-pointer rounded" value={"#" + (row.color || autoColor || "ffffff")} onChange={(e) => change({ color: e.target.value.slice(1) })} />
                  <button type="button" className="text-xs underline underline-offset-2" disabled={!row.color} onClick={() => change({ color: "" })}>{row.color ? "기본색 복원" : "자동 색상"}</button>
                </div>
              </>}
            </div>
          );
        })}
        <p className="text-xs leading-relaxed text-[#d6d7e5]">발음과 번역은 저장된 줄만 표시돼요. 선택한 자막이 모두 비어 있으면 해당 구간은 표시되지 않아요. 번역은 곡 편집의 ‘가사 번역’에서 입력하세요.</p>
      </> : <p className="text-xs text-[#d6d7e5]">두 줄을 같은 크기로 보거나 번역까지 함께 표시할 수 있어요.</p>}
    </div>
  );
}
