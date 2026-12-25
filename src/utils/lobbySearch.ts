import type { SongSummary } from "../types/song";
import { searchSongs } from "./search";
import { normalizeForSearch } from "./searchNormalize";

export function matchBook(title: string, owner: string, songs: SongSummary[], query: string) {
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

/** 접수 중인 노래책을 위로 올린다. 같은 상태끼리는 고른 정렬 순서를 지킨다. */
export function acceptingFirst<T extends { accepting: boolean | null | undefined }>(books: T[]): T[] {
  return [...books.filter((book) => book.accepting), ...books.filter((book) => !book.accepting)];
}
