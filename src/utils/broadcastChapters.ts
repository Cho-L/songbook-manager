export type Sheet = { start:number; lines:string[]; closed:boolean; externalLyrics?:boolean; end?:number; tracks?:{title:string;artist:string}[] };
export const chapterKey = (book:string) => "songbook:chapters:v1:" + book;
export const active = (sheet:Sheet, now:number) =>
  !sheet.closed && now >= sheet.start && now - sheet.start < 12 * 3600000;

export function stamp(seconds:number) {
  const h = Math.floor(seconds / 3600);
  const pair = (n:number) => String(n).padStart(2,"0");
  return (h ? h + ":" : "") + pair(Math.floor(seconds/60)%60) + ":" + pair(seconds%60);
}

export function append(sheet:Sheet, now:number, title:string, artist:string) {
  const label = [title,artist].map(s => s.replace(/\s+/g," ").trim()).filter(Boolean).join(" - ");
  if (!active(sheet,now) || !label) return sheet;
  const line = stamp(Math.floor((now-sheet.start)/1000)) + " " + label;
  const lines = sheet.lines.slice();
  if (lines.at(-1) === line) return sheet;
  if (lines.length === 1 && line.startsWith("00:00 ")) lines.pop();
  lines.push(line);
  return { ...sheet, lines, tracks:sheet.tracks && [...sheet.tracks,{title,artist}] };
}

export function chapterHint(lines:string[]) {
  let previous = -1;
  for (const [i,line] of lines.entries()) {
    const parts = /^(?:(\d{1,2}):)?([0-5]\d):([0-5]\d)\s+\S/.exec(line.trim());
    if (!parts) return (i+1) + "번째 줄의 시간과 제목을 확인하세요.";
    const seconds = Number(parts[1] ?? 0)*3600 + Number(parts[2])*60 + Number(parts[3]);
    if (!i && seconds !== 0) return "첫 챕터는 00:00부터 시작해야 해요.";
    if (i && seconds - previous < 10) return (i+1) + "번째 챕터는 이전보다 10초 이상 뒤에 시작해야 해요.";
    previous = seconds;
  }
  return lines.length < 3 ? "유튜브 챕터는 3개 이상 필요해요." : "마지막 챕터도 영상 끝까지 10초 이상인지 확인하세요.";
}

export function readSheet(book:string):Sheet|null {
  const data = JSON.parse(localStorage.getItem(chapterKey(book)) ?? "null");
  if (!data) return null;
  if (!Number.isSafeInteger(data.start) || typeof data.closed !== "boolean" ||
      !Array.isArray(data.lines) || !data.lines.every((s:unknown)=>typeof s==="string")) throw Error();
  return data;
}

export function saveSheet(book:string, sheet:Sheet|null) {
  if (sheet) localStorage.setItem(chapterKey(book),JSON.stringify(sheet));
  else localStorage.removeItem(chapterKey(book));
  window.dispatchEvent(new Event("songbook:chapters"));
}

export function appendExternal(sheet: Sheet, now: number, title: string, artist: string) {
  if (sheet.externalLyrics !== true || !Array.isArray(sheet.tracks)) return sheet;
  const last = sheet.tracks.at(-1);
  // Restarting the timer or switching screens on the same song is not a new chapter.
  if (last?.title === title && last.artist === artist) return sheet;
  return append(sheet, now, title, artist);
}
