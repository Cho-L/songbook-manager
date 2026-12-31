export interface SongReading {
  pron: boolean;
  first: boolean;
  trans: boolean;
  size: number;
  focus: number;
}

export function readingKey(userId?: string, bookId?: string, songId?: string) {
  if (!userId || userId !== bookId || !songId) return null;
  return "songbook:reading:v1:" + JSON.stringify([bookId, songId]);
}

export function parseReading(raw: string | null): SongReading | null {
  if (!raw) return null;
  try {
    const data = JSON.parse(raw);
    if (typeof data?.pron !== "boolean" || typeof data.trans !== "boolean" || typeof data.first !== "boolean") return null;
    if (![data.size, data.focus].every(n => Number.isInteger(n) && n >= 0 && n <= 3)) return null;
    return { first: data.first, pron: data.pron, trans: data.trans, size: data.size, focus: data.focus };
  } catch { return null; }
}
