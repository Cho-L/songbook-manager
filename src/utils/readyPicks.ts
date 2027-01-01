import type { Song } from "../types/song";
import type { preflight } from "./preflight";

type Check = ReturnType<typeof preflight>;

export function pickStatus(check: Check) {
  const { issues, captions, external, synced, mr, local } = check;
  const notes = issues.map(issue => issue === "MR 없음" && synced ? "외부 반주 확인 필요" : issue);
  if (captions?.partial.length) notes.push(`일부 자막 없음 ${captions.partial.length}줄`);
  if (!captions) notes.push("OBS 설정 미확인");
  const rank = issues.length ? 2 : notes.length ? 1 : 0;
  const labels = [
    external ? "외부 반주 확인됨" : mr ? "MR 등록" : "",
    synced ? (local ? "싱크(이 브라우저)" : "싱크") : "",
    ...notes,
  ].filter(Boolean);
  if (!rank) labels.push("자막 공백 없음");
  return { rank, labels };
}

export const SMART_PAGE_SIZE = 3;
const BATCH = SMART_PAGE_SIZE * 4;

// Keep history order within each tier. Group boundaries always align with pages.
export function pickPage<T extends { song: Song }>(
  picks: readonly T[], page: number, smart: boolean, inspect: (song: Song) => Check,
) {
  const size = smart ? SMART_PAGE_SIZE : 1;
  const offset = page * size;
  const start = smart ? Math.floor(offset / BATCH) * BATCH : offset;
  const candidates = picks.slice(start, start + (smart ? BATCH : 1))
    .map(pick => ({ ...pick, status: pickStatus(inspect(pick.song)) }));
  if (smart) candidates.sort((a, b) => a.status.rank - b.status.rank);
  return candidates.slice(offset - start, offset - start + size);
}
