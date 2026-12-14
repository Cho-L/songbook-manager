import { AlignCenter, AlignLeft, AlignRight } from "lucide-react";
import type { OverlaySettings } from "../../types/overlay";
import { decodeTracks, encodeTracks, presetTracks } from "../../utils/lyricTracks";

const layouts = [
  ["original", "원문만"],
  ["equal", "원문 + 발음"],
  ["triple", "번역 + 발음 + 원문"],
] as const;
const anchors = [
  ["tl","왼쪽 위","left"], ["tc","위쪽 중앙","center"], ["tr","오른쪽 위","right"],
  ["c","정중앙","center"],
  ["bl","왼쪽 아래","left"], ["bc","아래쪽 중앙","center"], ["br","오른쪽 아래","right"],
] as const;

export function CaptionQuickControls({ settings, change }: {
  settings: OverlaySettings;
  change: (patch: Partial<OverlaySettings>) => void;
}) {
  const rows = decodeTracks(settings.lyricsTracks);
  return (
    <div className="caption-quick">
      <div className="caption-layouts" role="group" aria-label="빠른 자막 구성">
        {layouts.map(([key, label]) => {
          const encoded = encodeTracks(presetTracks(key));
          return <button key={key} type="button" aria-pressed={settings.lyricsTracks === encoded}
            onClick={() => change({ lyricsTracks: encoded, lyricsMode: "current" })}>{label}</button>;
        })}
      </div>
      <p>구성을 선택하면 줄별 서식이 초기화되고 현재 가사만 표시돼요.</p>
      <div className="caption-adjust">
        <div>
          <h3>자막 위치</h3>
          <div className="caption-anchors" role="group" aria-label="자막 위치">
            {anchors.map(([position,label,align]) => (
              <button key={position} type="button" title={label} aria-label={label}
                aria-pressed={settings.position === position}
                onClick={() => change({ position, align, offsetX: 0, offsetY: 0 })}>
                <span/>
              </button>
            ))}
          </div>
        </div>
        <div className="caption-sliders">
          <label>전체 글자 크기 <span>{settings.size}%</span>
            <input type="range" aria-label="전체 글자 크기" min={60} max={200} value={settings.size}
              onChange={e => change({size: Number(e.target.value)})}/>
          </label>
          <div className="caption-colors">
            <label><input type="color" aria-label="기본 글자색" value={"#" + (settings.textColor || "ffffff")}
              onChange={e => change({textColor: e.target.value.slice(1)})}/>기본색</label>
            <label><input type="color" aria-label="자막 강조색" value={"#" + settings.accent}
              onChange={e => change({accent: e.target.value.slice(1), lyricAccent: true, useBookAccent: false})}/>강조색</label>
            <div role="group" aria-label="글자 정렬">
              {([["left","왼쪽",AlignLeft],["center","가운데",AlignCenter],["right","오른쪽",AlignRight]] as const).map(([align,label,Icon]) =>
                <button key={align} type="button" aria-label={label + " 정렬"} title={label + " 정렬"}
                  aria-pressed={settings.align === align} onClick={() => change({align})}><Icon size={16}/></button>)}
            </div>
          </div>
        </div>
      </div>
      {rows?.some(row => row.visible && row.color) && <p>줄별로 지정한 색은 기본색과 강조색보다 우선해요.</p>}
    </div>
  );
}
