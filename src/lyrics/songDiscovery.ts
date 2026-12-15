import { ARTIST_ALIAS_GROUPS, TITLE_ALIAS_ENTRIES } from "../data/aliasSeed";
import type { Song } from "../types/song";
import { getSongAliases } from "../utils/songAliases";
import type { LyricsCandidate } from "./types";
import { rememberedTitle, titleMemoryKey, titleMemorySnapshot } from "./titleMemory";
import { hasLyricsVersion, lyricsVersionsMatch } from "./versions";

export interface SongChoice {
  title: string;
  artist: string;
  alternate?: string;
  album?: string;
  source: "내 노래책" | "제목 사전" | "LRCLIB";
}

const key = (text: string) => text.normalize("NFKC").toLowerCase().replace(/\s+/gu, "");
const names = (artist: string) => ARTIST_ALIAS_GROUPS.find(group => group.some(a => key(a) === key(artist))) ?? [artist];
const japanese = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}]/u;
const matches = (values: string[], text: string) => values.some(value => key(value) === key(text));

/** One extra title-only query for a known original spelling, never an inferred artist. */
export function discoveryTitles(title: string) {
  const entry = TITLE_ALIAS_ENTRIES.find(e => matches(e.titles, title));
  const alternate = entry?.titles.find(t => japanese.test(t)) ?? entry?.titles.find(t => /[A-Za-z]/u.test(t));
  return alternate && key(alternate) !== key(title) ? [title, alternate] : [title];
}

/** Title matches expand discovery only. They never establish which artist the user meant. */
export function songChoices(title: string, artist: string, songs: Song[], records: LyricsCandidate[]): SongChoice[] {
  const choices = new Map<string, SongChoice>();
  const add = (item: SongChoice) => {
    const group = names(item.artist);
    if (!item.artist.trim() || (artist.trim() && !matches(group, artist))) return;
    const id = JSON.stringify([key(item.title), key(group[0])]);
    const previous = choices.get(id);
    if (!previous) choices.set(id, item);
    else {
      previous.album ??= item.album;
      previous.alternate ??= item.alternate;
    }
  };
  const snapshot = titleMemorySnapshot();
  for (const song of songs) {
    const titles = [song.title, ...(song.titleAliases ?? [])];
    if (!matches(titles, title) || !lyricsVersionsMatch(title, song.title)) continue;
    const alternate = rememberedTitle(titleMemoryKey(song), snapshot) ??
      titles.find(t => key(t) !== key(title) && lyricsVersionsMatch(title, t));
    add({ title, artist: song.artist, alternate, source: "내 노래책" });
  }
  for (const entry of TITLE_ALIAS_ENTRIES) {
    if (!entry.artist || !matches(entry.titles, title)) continue;
    const group = names(entry.artist);
    const saved = songs.find(s => matches(group, s.artist) && matches(entry.titles, s.title));
    const alternate = entry.titles.find(t => japanese.test(t)) ?? entry.titles.find(t => /[A-Za-z]/u.test(t));
    if (saved) add({ title, artist: saved.artist, alternate, source: "내 노래책" });
    add({ title, artist: group.find(a => /^[a-z]/iu.test(a)) ?? entry.artist, alternate, source: "제목 사전" });
  }
  const queries = discoveryTitles(title);
  for (const row of records) {
    if (row.instrumental) continue;
    const base = row.title.replace(/\s*(?:[(【[].*|[-–—|:]\s+.*)$/u, "");
    if (!matches(queries, row.title) && !(hasLyricsVersion(row.title) && matches(queries, base))) continue;
    // Only a confirmed pair can keep the translated title. A namesake retains its provider title.
    const same = [...choices.values()].find(c => matches(names(c.artist), row.artist) &&
      c.alternate && key(c.alternate) === key(row.title));
    add({ title: same?.title ?? row.title, artist: row.artist, album: row.album, source: "LRCLIB" });
  }
  return [...choices.values()].sort((a, b) =>
    Number(b.source === "내 노래책") - Number(a.source === "내 노래책") ||
    Number(hasLyricsVersion(a.title)) - Number(hasLyricsVersion(b.title)));
}

export function lookupIdentity(choice: SongChoice) {
  const aliases = getSongAliases(choice);
  const titles = [...new Set([choice.title, ...(choice.alternate ? [choice.alternate] : []), ...aliases.titles])];
  const artists = names(choice.artist);
  const native = titles.find(t => japanese.test(t)) ?? choice.alternate ?? choice.title;
  return {
    titles, artists,
    videoQuery: [native, choice.artist, japanese.test(native) ? "カラオケ" : "MR"].join(" "),
    accepts: (c: LyricsCandidate) => !c.instrumental && matches(titles, c.title) &&
      matches(artists, c.artist) && lyricsVersionsMatch(choice.title, c.title),
  };
}
