import type { Sheet } from "./broadcastChapters";
import { reportRange } from "./broadcastReport";

export const archiveKey = (book:string) => "songbook:broadcast-archive:v1:" + book;
export const broadcastLimit = 30;
type Track = {title:string; artist:string};
export type Recording = {start:number; end:number; tracks:Track[]};

// Keep a new copy of the explicitly allowed fields, including for older stored data.
export function recording(sheet:Sheet, now:number):Recording | null {
  const range = reportRange(sheet);
  if (!range || !Number.isSafeInteger(sheet.start) || sheet.start < 0 ||
      range.end > now || !sheet.tracks?.length) return null;
  return {...range, tracks:sheet.tracks.map(({title,artist})=>({title,artist}))};
}

export function asSheet(entry:Recording):Sheet {
  return {...entry, closed:true, lines:[]};
}

export function parseArchive(raw:string|null):Recording[] {
  if (raw === null) return [];
  const parsed = JSON.parse(raw);
  if (!Array.isArray(parsed) || parsed.length > broadcastLimit) throw Error("archive");
  const seen = new Set<number>();
  return parsed.map(item=>{
    const entry = item && recording(asSheet(item),Number.MAX_SAFE_INTEGER);
    if (!entry || seen.has(entry.start)) throw Error("invalid recording");
    seen.add(entry.start);
    return entry as Recording;
  }).sort((a,b)=>b.start-a.start);
}

export function addRecording(list:Recording[], item:Recording) {
  if (list.length >= broadcastLimit || list.some(r=>r.start===item.start)) return list;
  return [...list,item].sort((a,b)=>b.start-a.start);
}

const normalize = (text:string)=>text.normalize("NFKC").toLowerCase().replace(/\s+/g,"");
export function searchRecordings(list:Recording[], query:string) {
  const term = normalize(query);
  return term ? list.filter(r=>r.tracks.some(t=>normalize(t.title+" "+t.artist).includes(term))) : list;
}

export function archiveSummary(list:Recording[]) {
  const songs = new Map<string,Track & {count:number;last:number}>();
  let total = 0;
  for (const {start,tracks} of list) {
    for (const {title,artist} of tracks) {
      total++;
      const key = JSON.stringify([normalize(title),normalize(artist)]);
      const song = songs.get(key) ?? {title,artist,count:0,last:start};
      song.count++;
      song.last = Math.max(start,song.last);
      songs.set(key,song);
    }
  }
  const ranked = [...songs.values()].sort((a,b)=>b.count-a.count || b.last-a.last);
  const latest = Math.max(...list.map(r=>r.start));
  const pick = ranked.filter(s=>s.last<latest).sort((a,b)=>a.last-b.last)[0];
  return {total,unique:ranked.length,top:ranked[0],pick};
}

// The current chapter stays editable even if the separate archive write fails.
export function archiveFinishedShow(book: string, sheet: Sheet, now: number, store: Pick<Storage, "getItem" | "setItem"> = localStorage) {
  const entry = recording(sheet, now);
  if (!entry) return "empty";
  const key = archiveKey(book);
  const raw = store.getItem(key);
  const list = parseArchive(raw);
  const existing = list.find(item => item.start === entry.start);
  if (existing) return JSON.stringify(existing) === JSON.stringify(entry) ? "saved" : "conflict";
  if (list.length >= broadcastLimit) return "full";
  if (store.getItem(key) !== raw) return "conflict";
  store.setItem(key, JSON.stringify(addRecording(list, entry)));
  return "saved";
}
