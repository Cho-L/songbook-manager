import type { CSSProperties } from "react";
import type { BookDesign } from "../types/bookDesign";
import { hasLowTextContrast } from "./color";

const BOOK_FONTS = {
  clean: '"Noto Sans KR", "Apple SD Gothic Neo", "Malgun Gothic", system-ui, sans-serif',
  serif: '"Noto Serif KR", "AppleMyungjo", Batang, Georgia, serif',
} as const;

export function getBookAppearance(design: BookDesign): CSSProperties {
  const fontFamily = design.font === "clean" || design.font === "serif" ? BOOK_FONTS[design.font] : undefined;
  return {
    backgroundColor: design.backgroundColor,
    fontFamily,
    "--book-heading-font": fontFamily,
    "--book-accent-foreground": hasLowTextContrast("#000000", design.accentColor) ? "#ffffff" : "#000000",
    ...(design.backdrop === "karaoke" && {
      backgroundImage: `linear-gradient(180deg, color-mix(in srgb, ${design.backgroundColor} 84%, transparent), ${design.backgroundColor}), url("/karaoke-lobby.webp")`,
      backgroundPosition: "top center",
      backgroundRepeat: "no-repeat",
      backgroundSize: "100% 22rem, auto 22rem",
    }),
  } as CSSProperties;
}
