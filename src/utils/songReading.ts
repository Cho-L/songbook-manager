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

export const readingEvent = "songbook-reading-changed";

export function readSetting(key: string | null) {
  try { return key ? parseReading(localStorage.getItem(key)) : null; }
  catch { return null; }
}

export function readingDefaults() {
  try {
    return {
      pron: localStorage.getItem("songbook:show-pron") !== "0",
      first: localStorage.getItem("songbook:reading-first") === "1",
      trans: localStorage.getItem("songbook:show-translation") === "1",
    };
  } catch { return { pron: true, first: false, trans: false }; }
}

export type ReadingChange =
  | { type: "create"; value: SongReading }
  | { type: "resize"; field: "size" | "focus"; delta: -1 | 1 }
  | { type: "patch"; fields: Partial<SongReading> }
  | { type: "remove"; expected: SongReading };

export function changeReading(current: SongReading | null, change: ReadingChange) {
  if (change.type === "remove") {
    if (!current) return null;
    const keys = Object.keys(change.expected) as (keyof SongReading)[];
    return keys.every(field => current[field] === change.expected[field]) ? null : current;
  }
  if (change.type === "create") return current ?? change.value;
  if (!current) return null;
  if (change.type === "resize") {
    const value = Math.min(3, Math.max(0, current[change.field] + change.delta));
    return { ...current, [change.field]: value };
  }
  return { ...current, ...change.fields };
}

// A delayed edit must not recreate a removed setting or replace unrelated fields.
export async function writeReading(key: string, change: ReadingChange) {
  function commit() {
    const previous = parseReading(localStorage.getItem(key));
    if (change.type === "create" ? previous : !previous) return false;
    const next = changeReading(previous, change);
    if (change.type === "remove" && next) return false;
    if (next) localStorage.setItem(key, JSON.stringify(next));
    else localStorage.removeItem(key);
    window.dispatchEvent(new CustomEvent(readingEvent, { detail: key }));
    return true;
  }
  return navigator.locks ? navigator.locks.request(key, commit) : commit();
}

export function parseReadingBackup(text: string, owner: string, allowed: Set<string>) {
  const file = JSON.parse(text);
  if (!owner || file?.format !== "songbook-reading-v1" || file.owner !== owner ||
      !Array.isArray(file.songs)) throw new Error("invalid backup");
  const records = new Map<string, SongReading>();
  for (const entry of file.songs) {
    const value = parseReading(JSON.stringify(entry?.value));
    if (!value || typeof entry?.id !== "string" || records.has(entry.id)) throw new Error("invalid row");
    if (allowed.has(entry.id)) records.set(entry.id, value);
  }
  return records;
}
