import { signatureFor } from "./signatureLooks";
import { isStageBackdrop, type BookDesign } from "../types/bookDesign";
import { cleanBrand } from "./bookBrand";
import { hasLowTextContrast } from "./color";

const hex = (value: string, fallback: string) => /^#[a-f0-9]{6}$/i.test(value) ? value : fallback;
export function brandKit(design: BookDesign) {
  const bg = hex(design.backgroundColor, "#14161f");
  const readable = (color: string) => !hasLowTextContrast(color,bg);
  const fallback = readable("#ffffff") ? "#ffffff" : "#000000";
  const text = hex(design.textColor, fallback);
  const accent = hex(design.accentColor, fallback);
  return {
    finish: signatureFor(design)?.finish,
    bg, text: readable(text) ? text : fallback, accent: readable(accent) ? accent : fallback,
    cardAccent: hasLowTextContrast(accent, "#101320") ? "#ffffff" : accent,
    font: design.font === "serif" ? "serif" : design.font === "clean" ? "sans" : undefined,
    title: Array.from(design.title?.trim() ?? "").slice(0,30).join(""),
    theme: isStageBackdrop(design.backdrop) ? design.backdrop : undefined,
    avatar: cleanBrand(design.brand).avatar,
  } as const;
}
export type BrandKit = ReturnType<typeof brandKit>;
