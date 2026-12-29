import type { Recording } from "./broadcastArchive";
import type { Song } from "../types/song";

type Track = Pick<Song, "title" | "artist">;
type Entry = Pick<Song, "id" | "ownerId" | "title" | "artist">;
const normalize = (text: string) => text.normalize("NFKC").toLowerCase().replace(/\s+/g, "");
const key = (song: Track) => JSON.stringify([normalize(song.title), normalize(song.artist)]);

export function nextShow(book: string, current: Recording, archive: Recording[], songs: Entry[]) {
  const played = new Set(current.tracks.map(key));
  const artists = new Set(current.tracks.map(t => normalize(t.artist)).filter(Boolean));
  const past = archive.filter(r => r.end <= current.start && r.start < current.start)
    .sort((a,b) => b.start - a.start);
  const last = new Map<string, number>();
  past.forEach((recording, i) => {
    for (const track of recording.tracks) {
      const id = key(track);
      if (!last.has(id)) last.set(id, i + 1);
    }
  });
  const catalog = new Map<string, Entry | null>();
  for (const song of songs) {
    if (song.ownerId !== book || !song.title.trim()) continue;
    const id = key(song);
    catalog.set(id, catalog.has(id) ? null : song);
  }
  const picks = [...catalog].flatMap(([id, song]) => {
    if (!song || played.has(id)) return [];
    const gap = last.get(id);
    if (gap) return [{song, rank: gap, reason: gap === 1 ? "지난 보관 방송에서 선곡" : `이번 방송 포함 최근 기록 ${gap}편에 없어요`}];
    if (artists.has(normalize(song.artist))) return [{song, rank: 0, reason: "이번 방송 가수의 다른 곡"}];
    return [];
  }).sort((a,b) => b.rank - a.rank || a.song.title.localeCompare(b.song.title, "ko"));
  const previous = past[0];
  return {
    unique: played.size,
    previous: previous ? new Set(previous.tracks.map(key)).size : null,
    picks: played.size ? picks.slice(0, 3) : [],
  };
}
