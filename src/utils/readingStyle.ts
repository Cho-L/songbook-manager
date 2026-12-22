export const FONT_SIZE_ORDER = ["sm", "md", "lg", "xl"] as const;
export const LYRICS_SCALE_CLASS = ["text-base lg:text-lg", "text-lg lg:text-2xl", "text-xl lg:text-3xl", "text-2xl lg:text-4xl"];
export const CHORDS_SCALE_CLASS = ["text-sm", "text-base", "text-lg", "text-xl"];
// 코드는 정렬이 중요해서 폰트 설정과 무관하게 항상 고정폭(font-mono)을 쓴다.
// 가사만 사용자가 고른 폰트를 반영한다.
export const LYRICS_FONT_FAMILY_CLASS: Record<string, string> = {
  system: "",
  serif: "font-serif",
  mono: "font-mono",
};
