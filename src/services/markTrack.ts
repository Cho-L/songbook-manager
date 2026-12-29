import { append, appendExternal, readSheet, saveSheet } from "../utils/broadcastChapters";
import { notify } from "../components/ui/feedback";

type Track = { title:string; artist:string };
export function markTrack(book:string, track:Track, time=Date.now(), source: "manual" | "external" = "manual") {
  try {
    const sheet = readSheet(book);
    if (!sheet) return;
    const next = (source === "external" ? appendExternal : append)(sheet,time,track.title,track.artist);
    if (next !== sheet) saveSheet(book,next);
  } catch { notify("챕터를 저장하지 못했어요. 브라우저 저장 공간을 확인하세요.","error"); }
}
