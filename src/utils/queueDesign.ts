import { isStageBackdrop, type BookDesign, type StageBackdrop } from "../types/bookDesign";
import { getChromeCssVars, hasLowTextContrast } from "./color";

export interface QueueDesign {
  theme: StageBackdrop | "book";
  layout: "list" | "cards" | "compact";
  size: "normal" | "large";
  artist: boolean;
  numbers: boolean;
  motion: boolean;
  avatar: boolean;
  accent?: string;
}

export function cleanQueueDesign(value?: unknown): QueueDesign {
  const q = (value ?? {}) as Partial<QueueDesign>;
  return {
    theme: isStageBackdrop(q.theme) ? q.theme : "book",
    layout: q.layout === "cards" || q.layout === "compact" ? q.layout : "list",
    size: q.size === "large" ? "large" : "normal",
    artist: q.artist !== false, numbers: q.numbers !== false,
    motion: q.motion === true, avatar: q.avatar === true,
    ...(typeof q.accent === "string" && /^#[0-9a-f]{6}$/i.test(q.accent) && {accent:q.accent}),
  };
}

export function queuePalette(design: BookDesign, q: QueueDesign) {
  const bg = design.backgroundColor;
  const vars = getChromeCssVars(bg);
  const accent = q.accent ?? design.accentColor;
  return { ...vars, "--book-accent": accent, "--queue-highlight":
    hasLowTextContrast(accent,bg) ? vars["--book-chrome-text"] : accent };
}
