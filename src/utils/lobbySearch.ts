import type { Song } from "../types/song";
import { searchSongs } from "./search";
import { normalizeForSearch } from "./searchNormalize";

export function matchBook(title: string, owner: string, songs: Song[], query: string) {
  const key = normalizeForSearch(query);
  const named = !query.trim() || [title, owner].some((name) =>
    key ? normalizeForSearch(name).includes(key) : name.includes(query.trim())
  );
  const matches = key ? searchSongs(songs, query) : [];
  if (!named && !matches.length) return null;
  return {
    first: matches[0],
    count: matches.length,
    search: matches.length ? "?" + new URLSearchParams({ q: query.trim() }).toString() : "",
  };
}
