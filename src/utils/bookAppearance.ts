import type { CSSProperties } from "react";
import { isStageBackdrop, type BookDesign } from "../types/bookDesign";
import { hasLowTextContrast } from "./color";

export const BOOK_FONTS = {
  clean: '"Noto Sans KR", "Apple SD Gothic Neo", "Malgun Gothic", system-ui, sans-serif',
  serif: '"Noto Serif KR", "AppleMyungjo", Batang, Georgia, serif',
} as const;

export function getBookAppearance(design: BookDesign, stageCover = false): CSSProperties {
  const fontFamily = design.font === "clean" || design.font === "serif" ? BOOK_FONTS[design.font] : undefined;
  return {
    backgroundColor: design.backgroundColor,
    fontFamily,
    "--book-heading-font": fontFamily,
    "--book-accent-foreground": hasLowTextContrast("#000000", design.accentColor) ? "#ffffff" : "#000000",
    ...(stageCover && isStageBackdrop(design.backdrop) && {
      backgroundImage: `radial-gradient(ellipse 85% 24rem at 72% top, color-mix(in srgb, ${design.accentColor} 16%, transparent), transparent)`,
    }),
    ...(!stageCover && isStageBackdrop(design.backdrop) && {
      backgroundImage: `linear-gradient(180deg, color-mix(in srgb, ${design.backgroundColor} 72%, transparent), color-mix(in srgb, ${design.backgroundColor} 65%, transparent) 36%, ${design.backgroundColor} 100%), url("/stage/${design.backdrop}.svg")`,
      backgroundPosition: "top center, 72% top",
      backgroundRepeat: "no-repeat",
      backgroundSize: "100% 25rem, max(100%, 69rem) 25rem",
    }),
    ...(design.backdrop === "karaoke" && {
      backgroundImage: `linear-gradient(180deg, color-mix(in srgb, ${design.backgroundColor} 84%, transparent), ${design.backgroundColor}), url("/karaoke-lobby.webp")`,
      backgroundPosition: "top center",
      backgroundRepeat: "no-repeat",
      backgroundSize: "100% 22rem, auto 22rem",
    }),
  } as CSSProperties;
}
