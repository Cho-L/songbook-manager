import { requestQuery } from "./chatCommand";
import type { Song, SongSummary } from "../types/song";
import { getSongAliases } from "./songAliases";
import { isChoseongQuery, normalizeForSearch, splitTitleArtistQuery, toChoseong } from "./searchNormalize";

/** 검색 비교를 위해 NFKC·소문자·공백/기호 제거 */
const normalize = normalizeForSearch;

interface SongIndex {
  /** 제목/제목 별칭 */
  titles: string[];
  /** 가수/가수 별칭 */
  artists: string[];
  /** 그 밖의 필드 (작곡가/작사가/장르/태그) */
  others: string[];
  all: string[];
  choseong: string[];
}

const cache = new WeakMap<SongSummary, SongIndex>();

function indexOf(song: SongSummary): SongIndex {
  const hit = cache.get(song);
  if (hit) return hit;
  const al = getSongAliases(song);
  const titles = [song.title, ...al.titles].map(normalize).filter(Boolean);
  const artists = [song.artist, ...al.artists].map(normalize).filter(Boolean);
  const others = [song.composer, song.lyricist, song.genre, ...song.tags].map(normalize).filter(Boolean);
  const all = [...titles, ...artists, ...others];
  const idx = { titles, artists, others, all, choseong: [song.title, song.artist].map((s) => toChoseong(s ?? "").replace(/\s+/g, "")) };
  cache.set(song, idx);
  return idx;
}

const has = (fields: string[], q: string) => fields.some((f) => f.includes(q));

/** Chat requests only match song titles and their aliases. The caller decides how to handle multiple matches. */
export function findChatRequestSongs(songs: Song[], message: string): Song[] | null {
  const query = requestQuery(message);
  if (query === null) return null;
  const wholeTitle = normalize(query);
  if (!wholeTitle) return [];
  const separator = query.lastIndexOf("/");
  // Preserve song titles that contain a slash. A spaced slash is always a title/artist separator.
  if (separator >= 0 && !/\s\/|\/\s/u.test(query)) {
    const literalTitle = songs.filter((song) => indexOf(song).titles.includes(wholeTitle));
    if (literalTitle.length) return literalTitle;
  }
  const title = separator < 0 ? wholeTitle : normalize(query.slice(0, separator));
  const artist = separator < 0 ? "" : normalize(query.slice(separator + 1));
  if (!title || (separator >= 0 && !artist)) return [];

  const candidates = songs.filter(song => !artist || has(indexOf(song).artists, artist));
  const exact = candidates.filter(song => indexOf(song).titles.includes(title));
  if (exact.length) {
    const byArtist = artist && exact.filter(song => indexOf(song).artists.includes(artist));
    return byArtist && byArtist.length ? byArtist : exact;
  }
  // Without a slash, split only on an exact artist or artist alias. Keep ties.
  if (separator < 0 && /\s/u.test(query)) {
    const words = query.split(/\s+/u).map(normalize).filter(Boolean);
    const pairs = new Map<string, Set<string>>();
    for (let i=1; i<words.length; i++) {
      const a = words.slice(0,i).join("");
      const b = words.slice(i).join("");
      for (const [name,part] of [[a,b],[b,a]]) {
        if (!pairs.has(name)) pairs.set(name,new Set());
        pairs.get(name)!.add(part);
      }
    }
    const combined = songs.filter(song => {
      const fields = indexOf(song);
      return fields.artists.some(name => fields.titles.some(t=>pairs.get(name)?.has(t)));
    });
    if (combined.length) return combined;
  }
  return candidates.filter(song => has(indexOf(song).titles,title));
}

/**
 * 제목/가수/작곡가/작사가/장르/태그 + 다국어 별칭을 대상으로 검색한다.
 * - 대소문자·공백·기호·전각/반각·가타카나/히라가나 차이는 무시
 * - "이름에게 아이유" 처럼 여러 단어면 각 단어가 (서로 다른 필드여도) 모두 맞아야 한다
 * - "이름에게 / 아이유", "Dear Name / IU" 처럼 "제목 / 가수"로 쓰면 제목은 제목(별칭 포함)에, 가수는 가수(별칭 포함)에 맞춘다
 * - 초성만 입력하면("ㅇㅇㅇ") 제목/가수 초성으로 찾는다
 * 예전에 찾던 결과는 그대로 찾는다(검색어 전체가 한 필드에 포함되는 경우 포함).
 */
export function searchSongs<T extends SongSummary>(songs: T[], query: string): T[] {
  const raw = query.trim();
  const q = normalize(raw);
  if (!q) return songs;

  const pair = splitTitleArtistQuery(raw);
  const pairT = pair ? normalize(pair.title) : "";
  const pairA = pair ? normalize(pair.artist) : "";
  const tokens = raw.split(/\s+/).map(normalize).filter(Boolean);
  const choseong = isChoseongQuery(raw.replace(/\s+/g, ""));

  return songs.filter((song) => {
    const ix = indexOf(song);
    if (has(ix.all, q)) return true;
    if (pair && pairT && pairA && has(ix.titles, pairT) && has(ix.artists, pairA)) return true;
    if (tokens.length > 1 && tokens.every((t) => has(ix.all, t))) return true;
    if (choseong) {
      const c = raw.replace(/\s+/g, "");
      return ix.choseong.some((f) => f.includes(c));
    }
    return false;
  });
}
