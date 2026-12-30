import { STUDIO_THEMES } from "../types/bookDesign";
import { cleanProfileName } from "../types/overlay";
import { OVERLAY_KINDS, sanitizeStudioConfig, toStoredConfig, type OverlayKind, type StudioConfig } from "./overlayStudio";

export type ShowSet = Record<OverlayKind, StudioConfig>;
export interface NamedSet { name: string; configs: ShowSet }
export const looks = [
  { name: "네온 라이브", image: "neon", accent: "ff99dc", bg: "201335", sub: "eed7ff", font: "sans", weight: 800 },
  { name: "심야 라디오", image: "vinyl", accent: "ffcc86", bg: "291c1c", sub: "fce6ce", font: "serif", weight: 600 },
  { name: "달빛 발라드", image: "orbit", accent: "a2dafe", bg: "111b38", sub: "d6dfff", font: "sans", weight: 600 },
  ...STUDIO_THEMES.map(({ label, look }) => ({
    name: label, image: look.backdrop, accent: look.accentColor.slice(1),
    bg: look.backgroundColor.slice(1), sub: look.surfaceColor.slice(1),
    font: look.font === "serif" ? "serif" as const : "sans" as const,
    weight: look.font === "serif" ? 600 : 800,
  })),
] as const;

export const scenes = [
  { name:"라이브 콘서트", image:"prism", hint:"보랏빛 조명과 굵은 고딕", accent:"ff9de2", bg:"180f30", sub:"eee5ff", font:"sans", weight:800 },
  { name:"어쿠스틱 발라드", image:"brass", hint:"은은한 금빛 라인과 명조", accent:"ffda92", bg:"211813", sub:"fff0d8", font:"serif", weight:600 },
  { name:"시청자 신청곡", image:"pulse", hint:"민트 포인트와 도트 패턴", accent:"69ffda", bg:"08262c", sub:"dafff7", font:"sans", weight:800 },
] as const;

export function styleSet(base: ShowSet, look: typeof looks[number] | typeof scenes[number]): ShowSet {
  const finish = "hint" in look ? look.image : undefined;
  const { accent, bg, sub, font, weight } = look;
  const restyle = (kind: "song" | "lyrics") => sanitizeStudioConfig(kind, {
    box: { ...base[kind].box, finish, borderColor: "#" + accent },
    overlay: {
      ...base[kind].overlay, accent, useBookAccent: false, textColor: "ffffff", subColor: sub,
      bgColor: bg, background: "translucent", opacity: 86, fontFamily: font, fontWeight: weight,
      lyricAccent: true, animation: finish ? base[kind].overlay.animation : true, animStyle: weight === 800 ? "slide" : "fade",
    },
  });
  return {
    song: restyle("song"), lyrics: restyle("lyrics"),
    queue: sanitizeStudioConfig("queue", {
      box: { ...base.queue.box, finish, radius: finish==="brass" ? 8 : 18, borderColor: "#" + accent, borderW: finish ? base.queue.box.borderW : 2 },
      queue: { ...base.queue.queue, ac: "#" + accent, bgc: "#" + bg, tc: "#ffffff", bg: 90, fw: weight },
    }),
  };
}

export function storedSet(set: ShowSet) {
  return Object.fromEntries(OVERLAY_KINDS.map(k => [k, toStoredConfig(set[k])]));
}

export function parseSet(input: unknown): ShowSet | null {
  if (!input || typeof input !== "object") return null;
  const raw = input as Record<OverlayKind, StudioConfig>;
  const valid = (v: unknown) => v && typeof v === "object" && !Array.isArray(v);
  for (const k of OVERLAY_KINDS) {
    if (!valid(raw[k]?.box) || !valid(k === "queue" ? raw[k]?.queue : raw[k]?.overlay)) return null;
  }
  return {
    song: sanitizeStudioConfig("song", raw.song), lyrics: sanitizeStudioConfig("lyrics", raw.lyrics),
    queue: sanitizeStudioConfig("queue", raw.queue),
  };
}

// A saved look cannot enable requester names or change custom broadcast messages.
export function keepBroadcastOptions(next: ShowSet, current: ShowSet): ShowSet {
  const merged = parseSet(storedSet(next))!;
  merged.queue.queue.req = current.queue.queue.req;
  for (const k of ["song", "lyrics"] as const) {
    const { showRequester, idle, idleText, endMode, endText } = current[k].overlay;
    Object.assign(merged[k].overlay, { showRequester, idle, idleText, endMode, endText });
  }
  return merged;
}

export function setKey(book: string) {
  return "songbook:obs-sets:v1:" + book;
}

export function readSets(book: string): NamedSet[] {
  const list: unknown = JSON.parse(localStorage.getItem(setKey(book)) ?? "[]");
  if (!Array.isArray(list)) throw new Error("프리셋 목록을 읽을 수 없어요.");
  return list.map(item => {
    const configs = parseSet(item?.configs);
    if (!configs || typeof item.name !== "string" || !item.name.trim()) throw new Error("손상된 프리셋이 있어요.");
    return { name: cleanProfileName(item.name), configs };
  });
}

export function writeSets(book: string, list: NamedSet[]) {
  const items = list.map(({ name, configs }) => {
    const safe = parseSet(storedSet(configs))!;
    for (const k of ["song", "lyrics"] as const) {
      safe[k].overlay.idleText = "";
      safe[k].overlay.endText = "";
    }
    return { name, configs: storedSet(safe) };
  });
  localStorage.setItem(setKey(book), JSON.stringify(items));
}

// Copy only visual fields. Keep the user's lyric tracks, source size and motion.
export function brandSet(base: ShowSet, kit: import("./brandKit").BrandKit): ShowSet {
  const overlay = (kind: "song" | "lyrics") => {
    const current = base[kind];
    return sanitizeStudioConfig(kind, {
      box: { ...current.box, finish: kit.finish ?? current.box.finish, borderColor: kit.accent },
      overlay: {
        ...current.overlay, useBookAccent: false, accent: kit.accent.slice(1),
        bgColor: kit.bg.slice(1), textColor: kit.text.slice(1), subColor: kit.text.slice(1),
        background: "translucent", opacity: 100, fontFamily: kit.font ?? current.overlay.fontFamily,
      },
    });
  };
  return {
    song: overlay("song"), lyrics: overlay("lyrics"),
    queue: sanitizeStudioConfig("queue", {
      box: { ...base.queue.box, finish: kit.finish ?? base.queue.box.finish, borderColor: kit.accent },
      queue: { ...base.queue.queue, ac: kit.accent, bgc: kit.bg, tc: kit.text, bg: 100 },
    }),
  };
}
