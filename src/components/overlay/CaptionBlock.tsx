import { useLayoutEffect, useRef } from "react";
import type { OverlaySettings } from "../../types/overlay";
import type { LiveState } from "../../utils/liveBroadcast";
import { captionRows, highlightedTrack, type TrackStyle } from "../../utils/lyricTracks";

interface Props {
  state: Pick<LiveState, "lines" | "pron" | "trans" | "lineIndex">;
  settings: Pick<OverlaySettings, "lyricsMode" | "preset" | "lineHeight" | "letterSpacing">;
  rows: TrackStyle[];
  size: number;
  heightEm: number;
  prev: number;
  next: number;
  color: string;
  highlight: string;
  align: "left" | "center" | "right";
  animation?: string;
}

export function CaptionBlock({ state, settings, rows, size, heightEm, prev, next, color, highlight, align, animation }: Props) {
  const active = captionRows(rows, state, state.lineIndex);
  const before = settings.lyricsMode === "prevnext" && captionRows(rows, state, prev)[0];
  const after = settings.lyricsMode !== "current" && captionRows(rows, state, next)[0];
  const featured = highlightedTrack(active);
  return (
    <CaptionFrame heightEm={heightEm} settings={settings} align={align}>
      {before && <div data-neighbor="prev" style={{ color, opacity: .65 }}>{before.text}</div>}
      {active.map((row) => (
        <div key={row.id + ":" + state.lineIndex} data-track={row.id} className={animation}
          style={{ fontSize: size * row.size / 100 + "em", fontWeight: row.weight,
            color: row.color ? "#" + row.color : row.id === featured ? highlight : color }}>
          {row.text}
        </div>
      ))}
      {after && <div data-neighbor="next" style={{ color, opacity: .8 }}>{after.text}</div>}
    </CaptionFrame>
  );
}

export function CaptionFrame({ heightEm, settings, align, children, legacy = false }: {
  heightEm: number;
  settings: Props["settings"];
  align: Props["align"];
  children: React.ReactNode;
  legacy?: boolean;
}) {
  const host = useRef<HTMLDivElement>(null);
  const block = useRef<HTMLDivElement>(null);
  const banner = settings.preset === "banner";
  // Measure real wrapping in the OBS source's own pixels, independent of preview zoom.
  useLayoutEffect(() => {
    const box = host.current;
    const content = block.current;
    if (!box || !content) return;
    const fit = () => {
      const parent = box.parentElement;
      if (!parent || !box.clientWidth) return;
      const others = banner ? 0 : Math.max(0, parent.offsetHeight - box.offsetHeight);
      const budget = Math.max(1, heightEm * parseFloat(getComputedStyle(box).fontSize) - others - 2);
      const neighbors = content.querySelectorAll<HTMLElement>("[data-neighbor]");
      // Measure without the entrance translation. On tightly fitted captions
      // keep the fade but avoid sliding the last row past the clipping edge.
      content.style.setProperty("--caption-slide", "0px");
      content.style.fontSize = "1em";
      neighbors.forEach((el) => { el.hidden = false; });
      const fits = () => content.scrollHeight <= budget && content.scrollWidth <= box.clientWidth + 1;
      for (const neighbor of neighbors) {
        if (fits()) break;
        neighbor.hidden = true;
      }
      if (fits()) {
        const maxSlide = Math.max(0, budget - content.scrollHeight);
        content.style.setProperty("--caption-slide", `min(.25em, ${maxSlide}px)`);
        return;
      }
      let low = 0;
      let high = 1;
      for (let step = 0; step < 10; step++) {
        const mid = (low + high) / 2;
        content.style.fontSize = mid + "em";
        if (fits()) low = mid;
        else high = mid;
      }
      content.style.fontSize = low + "em";
    };
    fit();
    let width = box.clientWidth;
    const observer = new ResizeObserver(() => {
      if (box.clientWidth !== width) {
        width = box.clientWidth;
        fit();
      }
    });
    observer.observe(box);
    document.fonts?.addEventListener("loadingdone", fit);
    return () => {
      observer.disconnect();
      document.fonts?.removeEventListener("loadingdone", fit);
    };
  });

  return (
    <div ref={host} data-testid="overlay-lyrics" style={{ width: "100%", minWidth: 0, textAlign: align, overflowWrap: "anywhere", lineHeight: Math.max(1.3, settings.lineHeight / 100) }}>
      <div ref={block} style={{ display: "flex", flexDirection: "column", gap: legacy ? ".3em" : ".18em", letterSpacing: settings.letterSpacing / 100 + "em" }}>
        {children}
      </div>
    </div>
  );
}
