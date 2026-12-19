import type { Song } from "../types/song";
import { parseLyrics } from "./lyrics";

export function checkSong(song: Song) {
  const lines = parseLyrics(song.lyrics).filter(line => line.text.trim());
  const japanese = lines.filter(line => /[\p{Script=Hiragana}\p{Script=Katakana}]/u.test(line.text));
  const timed = lines.filter(line => line.time !== null).length;
  const mr = Boolean(song.youtubeVideoId?.trim());
  const lyrics = lines.length > 0;
  const synced = lyrics && timed === lines.length;
  const syncLabel = synced ? "싱크" : timed ? "일부 싱크" : "싱크 없음";
  const issues = [
    ...(!mr ? ["MR 없음"] : []),
    ...(!lyrics ? ["가사 없음"] : !synced ? [timed ? "일부만 싱크" : "가사 싱크 없음"] : []),
  ];
  return {
    song, mr, lyrics, synced, syncLabel, issues,
    missingPronunciation: japanese.some(line => !line.pron?.trim()),
    hasTranslation: lines.some(line => line.trans),
    hasPronunciation: lines.some(line => line.pron),
  };
}

export function moveTrack(ids: string[], from: number, to: number) {
  if (!Number.isInteger(from) || !Number.isInteger(to) || from === to ||
      from < 0 || to < 0 || from >= ids.length || to >= ids.length) return ids;
  const order = [...ids];
  const [moved] = order.splice(from, 1);
  order.splice(to, 0, moved);
  return order;
}
