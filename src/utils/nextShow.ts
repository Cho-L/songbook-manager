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
  const appearances = new Map<string, number>();
  past.forEach((recording, i) => {
    for (const id of new Set(recording.tracks.map(key))) {
      appearances.set(id, (appearances.get(id) ?? 0) + 1);
      if (!last.has(id)) last.set(id, i + 1);
    }
  });
  const catalog = new Map<string, Entry | null>();
  for (const song of songs) {
    if (song.ownerId !== book || !song.title.trim()) continue;
    const id = key(song);
    catalog.set(id, catalog.has(id) ? null : song);
  }
  const candidates = [...catalog].flatMap(([id, song]) => {
    if (!played.size || !song || played.has(id)) return [];
    const rank = last.get(id) ?? 0;
    const sameArtist = artists.has(normalize(song.artist));
    if (!rank && !sameArtist) return [];
    const count = appearances.get(id) ?? 0;
    const reason = rank === 0 ? "이번 방송 가수의 다른 곡"
      : rank === 1 ? "직전 보관 방송에서 선곡" : `이번 방송 포함 최근 기록 ${rank}편에 없어요`;
    return [{ song, rank, count, sameArtist, reason }];
  }).sort((a,b) => b.rank - a.rank || a.song.title.localeCompare(b.song.title, "ko"));

  const picks = candidates.slice(0, 3);
  const frequent = candidates.filter(c => c.count >= 2)
    .sort((a,b) => b.count - a.count || b.rank - a.rank)
    .slice(0, 3).map(c => ({ ...c, reason: `이전 보관 방송 ${past.length}편 중 ${c.count}편에서 선곡` }));
  const artist = candidates.filter(c => c.sameArtist)
    .sort((a,b) => Number(a.rank > 0) - Number(b.rank > 0))
    .slice(0, 3).map(c => ({ ...c, reason: c.count ? "이번 방송 가수의 다른 곡" :
      past.length ? "이번 방송 가수 · 이전 보관 기록에 없는 곡" : c.reason }));
  const previous = past.length ? new Set(past[0].tracks.map(key)) : null;
  return {
    unique: played.size,
    previous: previous?.size ?? null,
    repeated: previous ? [...played].filter(id => previous.has(id)).length : null,
    picks, frequent, artist,
  };
}
