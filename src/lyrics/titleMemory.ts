import type { Song } from "../types/song";
import { getSongAliases } from "../utils/songAliases";
import type { ScoredCandidate } from "./types";
import { hasLyricsVersion, lyricsVersionsMatch } from "./versions";

type Identity = Pick<Song, "ownerId" | "title" | "artist" | "titleAliases" | "artistAliases">;
const KEY = "songbook:confirmed-titles:v1";
const spelling = (s: string) => s.normalize("NFKC").trim().replace(/\s+/gu, " ").toLowerCase();
const valid = (s: unknown): s is string => typeof s === "string" && s.length <= 100 &&
  /[\p{L}\p{N}]/u.test(s) && !/\p{Cc}/u.test(s) && !hasLyricsVersion(s) &&
  !/^(?:(?:live|cover|remix|mr|instrumental|karaoke)\b|라이브|커버|ライブ|カバー|カラオケ)/iu.test(s);

export function titleMemoryKey(song?: Identity) {
  if (!song?.ownerId || !valid(song.title) || !song.artist.trim()) return "";
  return JSON.stringify([song.ownerId, spelling(song.artist), spelling(song.title)]);
}

export function canRememberTitle(song: Identity | undefined, candidate: ScoredCandidate) {
  if (!song || !titleMemoryKey(song) || !valid(candidate.title) || candidate.instrumental ||
      candidate.confirmationOnly || candidate.versionMismatch || !lyricsVersionsMatch(song.title, candidate.title)) return false;
  const aliases = getSongAliases(song);
  return [song.artist, ...aliases.artists].some(a => spelling(a) === spelling(candidate.artist)) &&
    ![song.title, ...aliases.titles].some(t => spelling(t) === spelling(candidate.title));
}

export function subscribeTitleMemory(update: () => void) {
  const onStorage = (event: StorageEvent) => {
    if (event.key === KEY || event.key === null) update();
  };
  window.addEventListener("storage", onStorage);
  window.addEventListener(KEY, update);
  return () => {
    window.removeEventListener("storage", onStorage);
    window.removeEventListener(KEY, update);
  };
}

export function titleMemorySnapshot() {
  try { return localStorage.getItem(KEY) ?? "[]"; }
  catch { return "[]"; }
}

function readAll(snapshot: string): [string, string][] {
  const rows: unknown = JSON.parse(snapshot);
  if (!Array.isArray(rows)) return [];
  return rows.slice(-150).filter((row): row is [string, string] =>
    Array.isArray(row) && row.length === 2 && typeof row[0] === "string" && typeof row[1] === "string");
}

export function rememberedTitle(key: string, snapshot = titleMemorySnapshot()) {
  if (!key) return;
  try {
    const title = readAll(snapshot).find(([id]) => id === key)?.[1];
    if (valid(title)) return title;
  } catch { /* storage unavailable */ }
}

/** Local spelling only. Never persist lyrics, search history or a provider ID here. */
export function setRememberedTitle(key: string, title?: string): boolean {
  if (!key || (title !== undefined && !valid(title))) return false;
  try {
    const next = readAll(localStorage.getItem(KEY) ?? "[]").filter(([id]) => id !== key);
    if (title) next.push([key, title.trim()]);
    localStorage.setItem(KEY, JSON.stringify(next.slice(-150)));
    if (typeof window !== "undefined") window.dispatchEvent(new Event(KEY));
    return true;
  } catch { return false; }
}
