import type { StatRow } from "./requestStats";
import { STATS_LIMIT } from "./requestStats";
import type { RecapData } from "./requestRecap";

const day = 86400000;
const korea = 9 * 3600000;
export function performanceReport(requests: StatRow[], direct: StatRow[], now: number, days: 1 | 7 | 30) {
  const start = Math.floor((now + korea) / day) * day - korea - (days - 1) * day;
  function completed(rows: StatRow[]) {
    return rows.filter(row => {
      const time = row.doneAt ? Date.parse(row.doneAt) : NaN;
      return row.status === "done" && time >= start && time <= now;
    });
  }
  const local = completed(direct);
  const requested = completed(requests.slice(0,STATS_LIMIT));
  const all = [...requested,...local];
  const counts = new Map<string, { title:string; artist:string; count:number }>();
  for (const row of all) {
    const key = row.songId ?? JSON.stringify([row.title,row.artist]);
    const previous = counts.get(key);
    if (previous) previous.count++;
    else counts.set(key, { title:row.title, artist:row.artist, count:1 });
  }
  const date = (ms:number) => new Date(ms+korea).toISOString().slice(0,10).replaceAll("-",".");
  const card: RecapData = {
    kind:"performance", days, period: days === 1 ? date(now) : date(start) + " – " + date(now),
    total:all.length, unique:counts.size, done:local.length,
    top:[...counts.values()].sort((a,b) => b.count - a.count).slice(0,3),
    scope:"한국 시간 · 완료일 기준" + (requests.length > STATS_LIMIT ? " · 신청 최신 500건 기준" : ""),
  };
  return { card, requested:requested.length, start };
}
