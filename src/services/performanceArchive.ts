import { supabase } from "./supabaseClient";
import { directKey, historyChanged, readPlays, type DirectPlay } from "../utils/directPerformances";
import { archiveLimit, localOnly, periodStart } from "../utils/performanceArchive";

export const pref = (id:string) => "songbook:cloud-performances:v1:" + id;
export function syncEnabled(id:string) {
  try { return !!supabase && localStorage.getItem(pref(id)) === "on"; }
  catch { return false; }
}

export function changeSync(id:string, enabled:boolean) {
  if (enabled) localStorage.setItem(pref(id),"on");
  else localStorage.removeItem(pref(id));
  window.dispatchEvent(new Event(historyChanged));
}

export async function fetchArchive(id:string, signal:AbortSignal) {
  if (!supabase) throw new Error();
  const now = Date.now();
  const output: DirectPlay[] = [];
  // Stable order, including different songs completed in the same millisecond.
  for (let offset=0; offset<archiveLimit; offset+=500) {
    const {data,error} = await supabase.from("direct_performances")
      .select("song_id,played_ms").eq("owner_id",id).gte("played_ms",periodStart(now,90)).lte("played_ms",now)
      .order("played_ms",{ascending:false}).order("song_id").range(offset,offset+499).abortSignal(signal);
    if (error || !data) throw new Error();
    output.push(...data.map(r=>({songId:r.song_id,time:Number(r.played_ms)})));
    if (data.length < 500) break;
  }
  return output.reverse();
}

export async function uploadPlays(id:string, plays:DirectPlay[]) {
  if (!supabase || !syncEnabled(id)) throw new Error();
  const {error,data} = await supabase.rpc("record_direct_plays",{
    p_owner:id, p_rows:plays.map(p=>({song_id:p.songId,played_ms:p.time})),
  }).abortSignal(AbortSignal.timeout(15000));
  if (error || !Number.isInteger(data)) throw new Error();
  // Only discard the exact local entries acknowledged by the server.
  const keys = new Set(plays.map(p => p.songId + ":" + p.time));
  const remaining = readPlays(id).filter(p=>!keys.has(p.songId + ":" + p.time));
  localStorage.setItem(directKey(id),JSON.stringify(remaining));
  window.dispatchEvent(new Event(historyChanged));
}

export async function deleteCloud(id:string, visible: DirectPlay[], play?:DirectPlay) {
  if (!supabase || !syncEnabled(id)) throw new Error();
  // Only clean copies present when deletion started. A later recording must survive.
  const before = readPlays(id);
  const unique = new Set(localOnly(before,play ? [play] : visible));
  const copies = new Set(before.filter(p => !unique.has(p)).map(p => p.songId+":"+p.time));
  let query = supabase.from("direct_performances").delete().eq("owner_id",id);
  if (play) query = query.eq("song_id",play.songId).eq("played_ms",play.time);
  const {error} = await query.abortSignal(AbortSignal.timeout(15000));
  if (error) throw new Error();
  try {
    if (copies.size) {
      const keep = readPlays(id).filter(p=>!copies.has(p.songId+":"+p.time));
      localStorage.setItem(directKey(id),JSON.stringify(keep));
    }
  } finally {
    window.dispatchEvent(new Event(historyChanged));
  }
}
