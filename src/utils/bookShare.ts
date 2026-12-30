import { brandKit } from "./brandKit";
import { isUuid } from "./songRequest";
import { featuredSongs } from "./bookBrand";
import type { BookDesign } from "../types/bookDesign";
import type { Song } from "../types/song";

export function publicBookUrl(origin: string, id: string, request: boolean) {
  if (!isUuid(id)) return null;
  const url = new URL(origin);
  if (!["https:", "http:"].includes(url.protocol)) return null;
  return url.origin + "/books/" + id + (request ? "/request" : "");
}

export function publicCard(title: string, design: BookDesign, songs: Song[]) {
  return {
    title,
    avatar: design.brand.avatar,
    banner: design.brand.banner,
    picks: featuredSongs(songs, design.brand.picks).map(({ title, artist }) => ({ title, artist })),
  };
}
export type PublicCard = ReturnType<typeof publicCard>;

export function cardStyle(design: BookDesign) {
  const { bg, text, accent, font } = brandKit(design);
  return { bg, text, accent, font };
}
export type CardStyle = ReturnType<typeof cardStyle>;
