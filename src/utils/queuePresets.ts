import type { StudioBox } from "./overlayStudio";
import type { QueueOverlaySettings } from "./queueOverlay";

export const queueLayouts = [
  { label: "크게 보기", n: 2, gap: 6, fw: 800, size: 32 },
  { label: "기본 목록", n: 4, gap: 4, fw: 700, size: 24 },
  { label: "촘촘하게", n: 6, gap: 2, fw: 600, size: 18 },
] as const;

export const queuePalettes = [
  { label: "네온", patch: { tc: "#fff5fd", ac: "#ff98de", bgc: "#211035", bg: 95 } },
  { label: "민트", patch: { tc: "#effffe", ac: "#74efd4", bgc: "#08242b", bg: 95 } },
  { label: "골드", patch: { tc: "#fffbef", ac: "#ffd379", bgc: "#1b1714", bg: 95 } },
] as const;

// Reserve up to two lines per title, a separate now-playing row, and overflow count.
// This estimates a size for the current OBS frame, without changing its dimensions.
export function queueLayout(layout: typeof queueLayouts[number], box: StudioBox, s: QueueOverlaySettings) {
  const { n, gap, fw, size } = layout;
  const inset = 2 * (box.borderW + box.padding);
  const rows = (s.sc ? 1 : 0) + (s.sn ? n : 0);
  const heightEm = (s.head ? 1.1 : 0) + rows * (3 + gap / 10) + (s.sn ? 1.1 + gap / 10 : 0);
  const fit = Math.floor(Math.min((box.h - inset) / Math.max(1, heightEm), (box.w - inset) / 16));
  return { patch: { n, fs: Math.max(12, Math.min(size, fit)), gap, fw }, tooSmall: fit < 12 };
}
