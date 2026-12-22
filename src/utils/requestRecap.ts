import type { requestStats } from "./requestStats";
import { STATS_LIMIT } from "./requestStats";
import { STUDIO_THEMES, type StageBackdrop } from "../types/bookDesign";

export function recapData(stats: ReturnType<typeof requestStats>, time: number, limited: boolean) {
  const date = (offset: number) => new Date(time + 9 * 3600000 - offset * 86400000)
    .toISOString().slice(0,10).replaceAll("-", ".");
  return {
    period: date(stats.daily.length - 1) + " – " + date(0),
    days: stats.daily.length,
    total: stats.total, done: stats.done, unique: stats.unique,
    top: stats.top.slice(0,3).map(({title, artist, count}) => ({title, artist, count})),
    scope: "한국 시간 · 신청일 기준 · 취소 및 거절 포함" + (limited ? " · 최근 " + STATS_LIMIT + "건 한정" : ""),
  };
}

export type RecapData = ReturnType<typeof recapData> & { kind?: "performance"|"broadcast"; metrics?:[string,string][] };

export function shorten(text: string, fits: (s: string) => boolean) {
  const clean = text.replace(/\s+/g," ").trim();
  if (fits(clean)) return clean;
  let result = "";
  for (const {segment} of new Intl.Segmenter("ko").segment(clean)) {
    if (!fits(result + segment + "…")) break;
    result += segment;
  }
  return result + "…";
}

export async function drawRecap(canvas: HTMLCanvasElement, data: RecapData, theme: StageBackdrop,
  vertical: boolean, channel: string, logo: File | null, cardAccent?: string) {
  const art = new Image();
  art.src = "/stage/" + theme + ".svg";
  const mark = new Image();
  const local = logo && URL.createObjectURL(logo);
  try {
    if (local) mark.src = local;
    await Promise.all([art.decode(), local && mark.decode(), document.fonts.ready]);
  } finally {
    if (local) URL.revokeObjectURL(local);
  }

  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Canvas unavailable");
  const w = canvas.width = 1080;
  const h = canvas.height = vertical ? 1350 : 1080;
  const ink = "#101320";
  const color = cardAccent ?? STUDIO_THEMES.find(t => t.look.backdrop === theme)?.look.accentColor ?? ({neon:"#ff94dd",sakura:"#ffbdca",orbit:"#b5c8ff",lagoon:"#72efda",vinyl:"#ffc27b"} as Record<string, string>)[theme];
  const text = (value: string, x: number, y: number, size: number, weight = 600, fill = "#fff", width = 948, right = false) => {
    ctx.font = weight + " " + size + 'px "Noto Sans KR", "Apple SD Gothic Neo", "Malgun Gothic", sans-serif';
    ctx.fillStyle = fill;
    ctx.textAlign = right ? "right" : "left";
    ctx.fillText(shorten(value, s => ctx.measureText(s).width <= width), x, y);
  };
  const box = (x:number,y:number,width:number,height:number,r:number,fill:string | CanvasGradient) => {
    ctx.fillStyle = fill;
    ctx.beginPath();
    ctx.roundRect(x,y,width,height,r);
    ctx.fill();
  };

  box(0,0,w,h,0,ink);
  const sky = vertical ? 510 : 362;
  const sw = Math.max(w,sky*1200/440);
  ctx.drawImage(art,(w-sw)*.75,0,sw,sw*440/1200);
  const fade = ctx.createLinearGradient(0,0,0,sky);
  fade.addColorStop(0,"#10132045");
  fade.addColorStop(.5,"#1013200a");
  fade.addColorStop(1,ink);
  box(0,0,w,sky,0,fade);
  box(0,sky,w,h-sky,0,ink);
  const shade = ctx.createLinearGradient(0,0,800,0);
  shade.addColorStop(0,"#101320f5");
  shade.addColorStop(1,"#10132000");
  box(0,0,w,sky,0,shade);
  if (local) {
    ctx.save();
    ctx.beginPath();
    ctx.arc(100,88,40,0,2*Math.PI);
    ctx.clip();
    const side = Math.min(mark.naturalWidth,mark.naturalHeight);
    ctx.drawImage(mark,(mark.naturalWidth-side)/2,(mark.naturalHeight-side)/2,side,side,60,48,80,80);
    ctx.restore();
  }
  text(channel.trim() || "SONGBOOK MANAGER",local ? 160 : 64,100,32,750,"#fff",420);
  const performance = data.kind === "performance";
  const broadcast = data.kind==="broadcast";
  text(broadcast ? "방송 결산" : performance ? "공연 결산" : "신청곡 결산",60,sky-121,90,850);
  text(data.period,65,sky-53,35,550,"#eef1ff");
  const band = vertical ? 182 : 152;
  box(60,sky,960,band,32,"#ffffff10");
  (data.metrics?.map(m=>m[0]) ?? (performance ? ["완료 기록","곡 수","직접 선곡"] : ["총 신청","신청된 곡","완료"])).forEach((label,i) => {
    const x = 100 + i*318;
    text(label,x,sky+band/2-21,29,500,"#c3c8d8");
    text(data.metrics?.[i][1] ?? [data.total,data.unique,data.done][i] + (i===1 ? "곡" : performance ? "회" : "건"),x,sky+band/2+51,broadcast ? 46 : 58,800,color,285);
  });
  const start = sky+band+(vertical?87:73);
  text(broadcast && !data.total ? "이날의 선곡" : performance ? "완료 기록이 많은 곡" : "많이 신청한 곡",64,start,39,750);
  const step = vertical ? 139 : 115;
  data.top.forEach(({title,artist,count},i) => {
    const y = start + 35 + i*step;
    box(64,y,952,2,0,"#ffffff24");
    text("0"+(i+1),64,y+step/2+13,38,800,color);
    text(title,162,y+step/2-1,36,700,"#fff",652);
    text(artist,162,y+step/2+37,27,500,"#bac1d9",652);
    if (count) text(count+(performance ? "회" : "건"),1014,y+step/2+12,36,750,"#fff",170,true);
  });
  text(data.scope,64,h-65,24,500,"#b5bbce",690);
  text("송북매니저",1014,h-65,28,800,color,220,true);
}
