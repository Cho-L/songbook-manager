import { ARTIST_ALIAS_GROUPS, TITLE_ALIAS_ENTRIES } from "../data/aliasSeed";
import type { Song } from "../types/song";

export type Identity = Pick<Song, "title" | "artist">;
export type MetadataInput = Identity & Partial<Pick<Song, "bpm" | "genre" | "titleAliases" | "artistAliases">>;
export type MetadataPatch = Omit<MetadataInput, keyof Identity>;
export type Recording = Identity & { bpm: number; album: string; genres: string[] };

const key = (text: string) => text.normalize("NFKC").trim().replace(/\s+/g," ").toLowerCase();
const same = (a: string, b: string) => key(a) === key(b);
const has = (list: string[], text: string) => list.some(value => same(value, text));

// Exact curated pairs only. Never transfer aliases from an unrelated namesake or a version.
export function identities({ title, artist }: Identity) {
  const artists = ARTIST_ALIAS_GROUPS.find(group => has(group, artist)) ?? [artist];
  const pairs = TITLE_ALIAS_ENTRIES.filter(entry => entry.artist && has(artists, entry.artist) && has(entry.titles, title));
  const titles = pairs.length === 1 ? pairs[0].titles : [title];
  return { titles, artists };
}

export function lookupPair(song: Identity) {
  const { titles, artists } = identities(song);
  return { title: titles.find(t => /[一-龯ぁ-んァ-ン]/u.test(t)) ?? song.title,
    artist: artists.find(a => /^[a-z]/i.test(a)) ?? song.artist };
}

export function matchesRecording(song: Identity, record: Identity) {
  const { titles, artists } = identities(song);
  return has(titles, record.title) && has(artists, record.artist);
}

export function suggestMetadata(song: MetadataInput, record?: Recording, genre?: string): MetadataPatch {
  if (!song.title.trim() || !song.artist.trim()) return {};
  const { titles, artists } = identities(song);
  const patch: MetadataPatch = {};
  const alternatives = (list: string[], original: string) => list.filter((t,i) =>
    !same(t, original) && !has(list.slice(0,i), t) && !/[,;，、\n]/.test(t) && t.length <= 100).slice(0,10);
  const names = alternatives(titles, song.title);
  const singers = alternatives(artists, song.artist);
  if (!song.titleAliases?.length && names.length) patch.titleAliases = names;
  if (!song.artistAliases?.length && singers.length) patch.artistAliases = singers;
  if (record && matchesRecording(song, record)) {
    if (song.bpm == null && Number.isInteger(record.bpm) && record.bpm > 0 && record.bpm <= 400) patch.bpm = record.bpm;
    if (!song.genre?.trim() && genre && record.genres.includes(genre)) patch.genre = genre;
  }
  return patch;
}

export function describePatch(p: MetadataPatch) {
  return [p.titleAliases?.join(" · "), p.artistAliases?.join(" · "), p.bpm && p.bpm + " BPM", p.genre].filter(Boolean).join(" / ");
}
