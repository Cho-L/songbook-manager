import type { Song } from "../types/song";
import type { OverlaySettings } from "../types/overlay";
import { preparedLyrics } from "../lyrics/prepareBook";
import { captionRows, decodeTracks, presetTracks } from "./lyricTracks";
import { checkPreparedSong } from "./playlistPrep";

type Settings = Pick<OverlaySettings, "lyricsTracks" | "lyricsPron">;
type Lines = Pick<ReturnType<typeof preparedLyrics>["lines"][number], "text" | "pron" | "trans">[];

export function captionCheck(lines: Lines, settings: Settings) {
  const tracks = decodeTracks(settings.lyricsTracks) ??
    presetTracks(settings.lyricsPron === "on" ? "equal" : "original");
  const state = {
    lines: lines.map(l => l.text),
    pron: lines.map(l => l.pron ?? ""),
    trans: lines.map(l => l.trans ?? ""),
  };
  const blank: number[] = [];
  const partial: number[] = [];
  const visible = tracks.filter(t => t.visible).length;
  lines.forEach((line, i) => {
    if (!line.text.trim()) return;
    const count = captionRows(tracks, state, i).length;
    if (!count) blank.push(i);
    else if (count < visible) partial.push(i);
  });
  return { blank, partial };
}

export function preflight(song: Song, settings?: Settings, confirmed = false) {
  const prepared = preparedLyrics(song);
  const base = checkPreparedSong(song, prepared);
  const captions = settings && captionCheck(prepared.lines, settings);
  const external = confirmed && !base.mr && base.synced;
  const issues = external ? [] : [...base.issues];
  if (captions?.blank.length) issues.push(`자막 공백 ${captions.blank.length}줄`);
  return { ...base, issues, external, captions };
}
