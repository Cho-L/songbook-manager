import type { Sheet } from "./broadcastChapters";
import type { StatRow } from "./requestStats";
import { STATS_LIMIT } from "./requestStats";
import type { RecapData } from "./requestRecap";

export function reportRange(sheet:Sheet) {
  if (!sheet.tracks || !Array.isArray(sheet.tracks) ||
    !sheet.tracks.every(t=>typeof t?.title==="string" && typeof t?.artist==="string")) return null;
  const end = sheet.closed ? sheet.end : sheet.start+43200000;
  if (end===undefined || !Number.isSafeInteger(end) || end<sheet.start ||
    end-sheet.start>43200000 || !Number.isFinite(new Date(end).getTime())) return null;
  return {start:sheet.start,end};
}

export function broadcastReport(sheet:Sheet, rows:StatRow[]|null):RecapData|null {
  const range = reportRange(sheet);
  if (!range || !sheet.tracks) return null;
  const {start,end} = range;
  const songs = new Map<string,{title:string;artist:string;count:number}>();
  let requests = 0;
  for (const row of rows?.slice(0,STATS_LIMIT) ?? []) {
    const time = Date.parse(row.requestedAt);
    if (!(time>=start && time<=end) || row.source==="admin" ||
        row.status==="canceled" || row.status==="rejected") continue;
    requests++;
    const key = row.songId ?? JSON.stringify([row.title,row.artist]);
    const song = songs.get(key) ?? {title:row.title,artist:row.artist,count:0};
    song.count++;
    songs.set(key,song);
  }
  const date = (ms:number)=>new Date(ms+9*3600000).toISOString().slice(0,16).replace("T"," ").replaceAll("-",".");
  const minutes = Math.floor((end-start)/60000);
  const limited = rows && rows.length>STATS_LIMIT;
  const count = !rows ? "미확인" : requests+"건"+(limited ? "*" : "");
  const duration = minutes===0 ? "1분 미만" : minutes<60 ? minutes+"분" : Math.floor(minutes/60)+"시간"+(minutes%60 ? " "+minutes%60+"분" : "");
  return {
    kind:"broadcast",days:1,period:date(start)+" – "+date(end).slice(date(start).slice(0,10)===date(end).slice(0,10)?11:0),
    total:requests,unique:songs.size,done:sheet.tracks.length,
    metrics:[["기록 시간",duration],["곡 기록",sheet.tracks.length+"회"],["시청자 신청",count]],
    top:requests ? [...songs.values()].sort((a,b)=>b.count-a.count).slice(0,3) :
      sheet.tracks.slice(0,3).map(({title,artist})=>({title,artist,count:0})),
    scope:"한국 시간 · "+(!rows ? "신청 기록 조회 실패" : (limited ? "*최근 500건 중 · " : "")+"취소·거절·관리자 제외"),
  };
}
