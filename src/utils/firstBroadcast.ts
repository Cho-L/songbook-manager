import type { Song } from "../types/song";
import { checkSong } from "./playlistPrep";

// 한 곡 안에 MR과 전체 싱크가 함께 있어야 한다. 실제 재생 가능 여부는 리허설에서 확인한다.
export function firstRehearsal(songs: Song[]) {
  const ready = songs.find(song => song.youtubeVideoId?.trim() && checkSong(song).synced);
  const target = ready ?? songs.find(song => song.youtubeVideoId?.trim()) ?? songs[0];
  return { target, ready: Boolean(ready) };
}

export function firstBroadcastProgress(count: number, ready: boolean, obs: boolean, accepting?: boolean) {
  return 1 + Number(count > 0) + Number(count > 0 && ready) + Number(obs) + Number(accepting === true);
}
