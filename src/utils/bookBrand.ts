import { cleanQueueDesign, type QueueDesign } from "./queueDesign";
import type { Song } from "../types/song";

export const channels = [
  { key: "soop", label: "SOOP", example: "https://ch.sooplive.co.kr/mychannel" },
  { key: "chzzk", label: "치지직", example: "https://chzzk.naver.com/채널ID" },
  { key: "youtube", label: "YouTube", example: "https://www.youtube.com/@mychannel" },
  { key: "cafe", label: "네이버 카페", example: "https://cafe.naver.com/mycafe" },
] as const;
export type Channel = typeof channels[number]["key"];
export type Photo = "avatar" | "banner";
export interface BookBrand {
  queue?: QueueDesign;
  avatar?: string;
  banner?: string;
  links: Partial<Record<Channel, string>>;
  picks: string[];
}

export function channelUrl(key: Channel, input: string): string | undefined {
  if (!input || input.length > 512) return;
  try {
    const url = new URL(input.trim());
    if (url.protocol !== "https:" || url.username || url.password || url.port) return;
    const path = decodeURIComponent(url.pathname).replace(/\/$/, "");
    const host = url.hostname;
    const allowed = {
      soop: ["ch.sooplive.co.kr", "www.sooplive.co.kr"].includes(host) && /^\/[a-z0-9_-]+$/i.test(path),
      chzzk: host === "chzzk.naver.com" && /^\/[a-f0-9]{32}$/i.test(path),
      youtube: ["youtube.com", "www.youtube.com", "m.youtube.com"].includes(host)
        && /^\/(?:@|channel\/|c\/|user\/)[\p{L}\p{M}\p{N}_.-]+$/u.test(path),
      cafe: ["cafe.naver.com", "m.cafe.naver.com"].includes(host) && /^\/[a-z0-9_-]+$/i.test(path),
    };
    if (allowed[key]) return url.origin + url.pathname;
  } catch {
    return;
  }
}

export function cleanBrand(raw: unknown): BookBrand {
  const b = (raw ?? {}) as Partial<BookBrand>;
  const links: BookBrand["links"] = {};
  for (const { key } of channels) {
    const value = b.links?.[key];
    const safe = typeof value === "string" && channelUrl(key, value);
    if (safe) links[key] = safe;
  }
  const picks: string[] = [];
  if (Array.isArray(b.picks)) {
    for (const id of b.picks) {
      if (typeof id === "string" && id && id.length <= 128 && !picks.includes(id)) picks.push(id);
      if (picks.length === 3) break;
    }
  }
  const brand: BookBrand = { links, picks };
  if (b.queue && typeof b.queue === "object") brand.queue = cleanQueueDesign(b.queue);
  for (const key of ["avatar", "banner"] as const) {
    const value = b[key];
    if (typeof value === "string" && value.length <= limits[key] && /^data:image\/jpeg;base64,\/9j\/[A-Za-z0-9+/]+={0,2}$/.test(value)) {
      brand[key] = value;
    }
  }
  return brand;
}

export function featuredSongs(songs: Song[], ids: string[]) {
  return ids.map(id => songs.find(song => song.id === id)).filter((song): song is Song => !!song);
}

const limits = { avatar: 38000, banner: 152000 };

// Only the resized pixel data is shared. Discard source metadata and animation.
export async function preparePhoto(file: File, key: Photo) {
  if (!["image/jpeg", "image/png", "image/webp"].includes(file.type) || file.size > 5 * 1024 * 1024) {
    throw new Error("5MB 이하의 JPG, PNG, WebP 이미지를 선택해 주세요.");
  }
  const source = await createImageBitmap(file);
  try {
    const canvas = document.createElement("canvas");
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("이미지 변환을 지원하지 않는 브라우저예요.");
    const ratio = key === "avatar" ? 1 : 3;
    const w = Math.min(source.width, source.height * ratio);
    const h = w / ratio;
    for (const scale of [1, .75, .5]) {
      canvas.width = Math.min(w, (key === "avatar" ? 256 : 1440) * scale);
      canvas.height = Math.max(1, Math.round(canvas.width / ratio));
      ctx.fillStyle = "#16192c";
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.drawImage(source, (source.width-w)/2, (source.height-h)/2, w, h, 0, 0, canvas.width, canvas.height);
      for (const quality of [.86, .7, .52]) {
        const data = canvas.toDataURL("image/jpeg", quality);
        if (data.startsWith("data:image/jpeg;base64,/9j/") && data.length <= limits[key]) return data;
      }
    }
    throw new Error("이미지를 더 작게 줄여서 다시 선택해 주세요.");
  } finally {
    source.close();
  }
}

export function movePick(ids: string[], index: number, offset: -1 | 1) {
  const target = index + offset;
  if (!ids[index] || !ids[target]) return ids;
  const next = [...ids];
  [next[index], next[target]] = [next[target], next[index]];
  return next;
}
