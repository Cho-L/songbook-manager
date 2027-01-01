import type { Song } from "../types/song";
import { searchSongs } from "./search";

export const ORDER_SIZE = 30;

// Keep original positions when a song has been removed or appears twice.
export function concertOrder(ids: string[], byId: Map<string, Song>) {
  return ids.flatMap((id, index) => {
    const song = byId.get(id);
    return song ? [{ song, index }] : [];
  });
}

export function filterOrder(rows: ReturnType<typeof concertOrder>, query: string) {
  const text = query.trim();
  if (!text) return rows;
  if (/^#\d+$/.test(text)) return rows.filter(row => row.index + 1 === Number(text.slice(1)));
  const matches = new Set(searchSongs(rows.map(row => row.song), text));
  return rows.filter(row => matches.has(row.song));
}
