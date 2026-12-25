import type { BookBrand } from "../utils/bookBrand";
export type BookDesignPreset = "default" | "light" | "dark" | "minimal" | "modern";
export type BookBackdrop = "none" | "karaoke" | StageBackdrop;
export type BookFont = "default" | "clean" | "serif";
export type SongDisplayMode = "list" | "card";

export interface BookDesign {
  preset: BookDesignPreset;
  accentColor: string;
  backgroundColor: string;
  surfaceColor: string;
  textColor: string;
  backdrop: BookBackdrop;
  brand: BookBrand;
  stageMotion: boolean;
  font: BookFont;
  title: string | null; // null이면 "OO의 노래책" 기본값 사용
  description: string | null;
  songDisplay: SongDisplayMode;
  /** 첫 화면 노래책 목록에 표시할지. 꺼도 링크로는 열 수 있다. */
  isListed: boolean;
}

export const DEFAULT_BOOK_DESIGN: BookDesign = {
  preset: "default",
  accentColor: "#fbbf24", // 기존 amber-400
  backgroundColor: "#14161F", // 기존 기본 배경
  surfaceColor: "#ffffff", // 카드 배경 - 항상 낮은 불투명도(surfaceOpacity)와 함께 사용
  textColor: "#f2f0ea",
  backdrop: "none",
  brand: { picks: [], links: {} },
  stageMotion: false,
  font: "default",
  title: null,
  description: null,
  songDisplay: "list",
  isListed: true,
};

interface BookDesignPresetValues {
  accentColor: string;
  backgroundColor: string;
  surfaceColor: string;
  textColor: string;
}

/**
 * 프리셋은 4가지 색상 토큰을 한 번에 적용하는 트리거다 (Phase 8의 SongMode 테마와
 * 같은 방식). 적용 후에는 사용자가 각 색상을 자유롭게 다시 커스텀할 수 있다.
 */
export const BOOK_DESIGN_PRESETS: Record<BookDesignPreset, BookDesignPresetValues> = {
  default: {
    accentColor: "#fbbf24",
    backgroundColor: "#14161F",
    surfaceColor: "#ffffff",
    textColor: "#f2f0ea",
  },
  dark: {
    accentColor: "#f59e0b",
    backgroundColor: "#000000",
    surfaceColor: "#ffffff",
    textColor: "#f2f0ea",
  },
  light: {
    accentColor: "#d97706",
    backgroundColor: "#ffffff",
    surfaceColor: "#000000",
    textColor: "#1a1a1a",
  },
  minimal: {
    accentColor: "#9ca3af",
    backgroundColor: "#0a0a0a",
    surfaceColor: "#ffffff",
    textColor: "#e5e5e5",
  },
  modern: {
    accentColor: "#22d3ee",
    backgroundColor: "#0f1420",
    surfaceColor: "#22d3ee",
    textColor: "#e8f6fa",
  },
};

/** Apply the lobby look as a starting point without changing the book's content or layout. */
export const KARAOKE_BOOK_LOOK = {
  accentColor: "#ab3b78",
  backgroundColor: "#fbf4f5",
  surfaceColor: "#8a4e75",
  textColor: "#352134",
  backdrop: "karaoke",
  font: "clean",
} satisfies Partial<BookDesign>;

export const STUDIO_THEMES = [
  { label: "네온 도쿄", look: { backdrop: "tokyo", font: "clean", backgroundColor: "#160e34", surfaceColor: "#c397ff", accentColor: "#ff94da", textColor: "#fffaf7" } },
  { label: "라이브 하우스", look: { backdrop: "livehouse", font: "clean", backgroundColor: "#061c32", surfaceColor: "#a2dffc", accentColor: "#79ecff", textColor: "#fffaf7" } },
  { label: "미드나잇 재즈", look: { backdrop: "jazz", font: "serif", backgroundColor: "#21151c", surfaceColor: "#f8a981", accentColor: "#ffce8a", textColor: "#fffaf7" } },
  { label: "사쿠라 드림", look: { backdrop: "bloom", font: "serif", backgroundColor: "#361c32", surfaceColor: "#ffc1d8", accentColor: "#ffc6da", textColor: "#fffaf7" } },
  { label: "레트로 노래방", look: { backdrop: "retro", font: "clean", backgroundColor: "#210f42", surfaceColor: "#ff97fc", accentColor: "#ffe185", textColor: "#fffaf7" } },
  { label: "블랙 럭셔리", look: { backdrop: "noir", font: "serif", backgroundColor: "#15120e", surfaceColor: "#ffdfb2", accentColor: "#f9d48d", textColor: "#fffaf7" } },
] as const;

export const STAGE_THEMES = [
  { label: "네온 시티", look: { backdrop: "neon", font: "clean", backgroundColor: "#140f29", surfaceColor: "#cfbaff", accentColor: "#ff85cf", textColor: "#fff5fe" } },
  { label: "벚꽃 편지", look: { backdrop: "sakura", font: "serif", backgroundColor: "#fff4f1", surfaceColor: "#ad4d76", accentColor: "#a32b58", textColor: "#401c31" } },
  { label: "달의 궤도", look: { backdrop: "orbit", font: "serif", backgroundColor: "#0c1634", surfaceColor: "#90bcfe", accentColor: "#a4d9ff", textColor: "#f5f7ff" } },
  { label: "민트 파도", look: { backdrop: "lagoon", font: "clean", backgroundColor: "#eafaf5", surfaceColor: "#06716a", accentColor: "#00655d", textColor: "#123c3c" } },
  { label: "심야 레코드", look: { backdrop: "vinyl", font: "serif", backgroundColor: "#251419", surfaceColor: "#ffab73", accentColor: "#ffc482", textColor: "#fff3da" } },
  ...STUDIO_THEMES,
] as const;

export type StageBackdrop = typeof STAGE_THEMES[number]["look"]["backdrop"];
export function isStageBackdrop(value: unknown): value is StageBackdrop {
  return STAGE_THEMES.some(theme => theme.look.backdrop === value);
}
