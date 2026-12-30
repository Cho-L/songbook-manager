import type { BookDesign, StageBackdrop } from "../types/bookDesign";
import type { Finish } from "./studioFinish";

type Look = Pick<BookDesign, "font" | "backgroundColor" | "surfaceColor" | "accentColor" | "textColor"> & { backdrop: StageBackdrop };

// Use existing backdrop IDs and palette fields so older clients can render saved books.
export const signatureLooks = [
  { name: "재즈 라운지", finish: "brass", look: { backdrop: "jazz", font: "serif", backgroundColor: "#211022", surfaceColor: "#ea9d87", accentColor: "#ffd591", textColor: "#fff5df" } },
  { name: "네온 라이브홀", finish: "pulse", look: { backdrop: "livehouse", font: "clean", backgroundColor: "#061c25", surfaceColor: "#81cfff", accentColor: "#6fffe4", textColor: "#edffff" } },
  { name: "별빛 콘서트", finish: "prism", look: { backdrop: "orbit", font: "serif", backgroundColor: "#191332", surfaceColor: "#a799ff", accentColor: "#efbcff", textColor: "#fbf6ff" } },
] as const satisfies readonly { name:string; finish:Finish; look:Look }[];

export function signatureFor(design: BookDesign) {
  return signatureLooks.find(({look}) =>
    look.backdrop === design.backdrop && look.font === design.font &&
    look.backgroundColor === design.backgroundColor && look.accentColor === design.accentColor &&
    look.surfaceColor === design.surfaceColor && look.textColor === design.textColor);
}

export function coverImage(banner: string | undefined, theme: StageBackdrop | undefined) {
  return banner || (theme && `/stage/${theme}.svg`);
}
