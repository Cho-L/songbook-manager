import { BOOK_FONTS } from "./bookAppearance";
import qrcode from "qrcode-generator";
import type { CardStyle, PublicCard } from "./bookShare";
import { STUDIO_THEMES, type StageBackdrop } from "../types/bookDesign";
import { shorten } from "./requestRecap";

// Keep the four-module quiet zone and integer pixels even after compositing.
function qrCanvas(url: string, size: number) {
  const qr = qrcode(0, "M");
  qr.addData(url);
  qr.make();
  const count = qr.getModuleCount();
  const cell = Math.floor(size / (count + 8));
  if (!cell) throw new Error("QR too large");
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = (count + 8) * cell;
  const ctx = canvas.getContext("2d")!;
  ctx.fillStyle = "white";
  ctx.fillRect(0, 0, canvas.width, canvas.width);
  ctx.fillStyle = "#080b17";
  for (let row = 0; row < count; row++) {
    for (let col = 0; col < count; col++) {
      if (qr.isDark(row, col)) ctx.fillRect((col+4)*cell, (row+4)*cell, cell, cell);
    }
  }
  return canvas;
}

export function encode(canvas: HTMLCanvasElement): Promise<Blob> {
  return new Promise((resolve, reject) => canvas.toBlob(blob => blob ? resolve(blob) : reject(new Error("PNG unavailable")), "image/png"));
}

export function makeQr(url: string) {
  return encode(qrCanvas(url, 1024));
}

async function load(src: string) {
  const image = new Image();
  image.src = src;
  await image.decode();
  return image;
}

export async function makeCard(data: PublicCard, url: string, request: boolean, tall: boolean, theme: StageBackdrop | "banner", style?: CardStyle) {
  const [art, avatar] = await Promise.all([
    load(theme === "banner" ? data.banner! : "/stage/" + theme + ".svg"),
    data.avatar ? load(data.avatar) : undefined,
    document.fonts.ready,
  ]);
  const canvas = document.createElement("canvas");
  const w = canvas.width = 1080;
  const h = canvas.height = tall ? 1350 : 1080;
  const ctx = canvas.getContext("2d")!;
  const sky = tall ? 494 : 366;
  const accent = style?.accent ?? STUDIO_THEMES.find(t => t.look.backdrop === theme)?.look.accentColor ?? ({ orbit:"#b2cbff", neon:"#ff9fdf", sakura:"#ffc1d7", lagoon:"#87ecdd", vinyl:"#ffd494", banner:"#cbc2ff" } as Record<string, string>)[theme];
  const ink = style?.bg ?? "#101323";
  const textColor = style?.text ?? "#ffffff";
  const font = style?.font === "serif" ? BOOK_FONTS.serif : BOOK_FONTS.clean;
  if (style?.font) await document.fonts.load("700 54px " + font, data.title).catch(() => []);

  const line = (text: string, x: number, y: number, size: number, width: number, color = textColor, weight = 700) => {
    ctx.font = weight + " " + size + "px " + (style && weight >= 700 ? font : BOOK_FONTS.clean);
    ctx.fillStyle = color;
    ctx.fillText(shorten(text, s => ctx.measureText(s).width <= width), x, y);
  };
  ctx.fillStyle = ink;
  ctx.fillRect(0,0,w,h);
  const scale = Math.max(w / art.naturalWidth, sky / art.naturalHeight);
  ctx.drawImage(art, (w-art.naturalWidth*scale)*.7, (sky-art.naturalHeight*scale)/2, art.naturalWidth*scale, art.naturalHeight*scale);
  const shade = ctx.createLinearGradient(0,0,0,sky);
  shade.addColorStop(0,"#10132322");
  shade.addColorStop(.45,"#1013230d");
  shade.addColorStop(style ? .84 : 1,ink);
  ctx.fillStyle = shade;
  ctx.fillRect(0,0,w,sky);
  ctx.fillStyle = ink;
  ctx.beginPath();
  ctx.roundRect(60,54,278,66,33);
  ctx.fill();
  line("♪   SONGBOOK",88,98,30,236,accent);
  if (style) {
    // A small equalizer echoes the record labels in the book.
    ctx.fillStyle = ink;
    ctx.beginPath();
    ctx.roundRect(832,54,188,66,33);
    ctx.fill();
    ctx.fillStyle = accent;
    [12,23,36,19,29,12,24,40,18,30,14].forEach((height, i) => {
      ctx.beginPath();
      ctx.roundRect(862 + 12*i,87-height/2,7,height,3);
      ctx.fill();
    });
  }
  if (avatar) {
    ctx.save();
    ctx.beginPath();
    ctx.arc(120,sky-9,60,0,Math.PI*2);
    ctx.clip();
    ctx.drawImage(avatar,60,sky-69,120,120);
    ctx.restore();
  }
  const left = avatar ? 210 : 60;
  const title = data.title.trim() || "노래책";
  const size = title.length > 14 ? 54 : 74;
  line(title,left,sky+14,size,1018-left);
  const bottom = h-404;
  const tracks = data.picks.map(song => song.title + "  ·  " + song.artist);
  if (tracks.length) {
    line("대표곡",64,sky+102,29,300,accent);
    tracks.forEach((track,i) => {
      const y = sky+161+i*(tall ? 78 : 55);
      line("0"+(i+1),64,y,28,72,accent);
      line(track,138,y,tall ? 39 : 34,875,style?.text ?? "#f0f2ff",550);
    });
  } else {
    line("오늘 듣고 싶은 노래가 있나요?",64,(sky+bottom)/2+32,48,950,accent);
  }
  ctx.strokeStyle = style ? accent + "88" : "#555974";
  ctx.lineWidth = 2;
  ctx.setLineDash([12,12]);
  ctx.beginPath();
  ctx.moveTo(64,bottom);
  ctx.lineTo(1016,bottom);
  ctx.stroke();
  const qr = qrCanvas(url, 324);
  const offset = Math.round((324-qr.width)/2);
  ctx.drawImage(qr,692+offset,bottom+40+offset);
  line(request ? "신청곡 고르기" : "노래책 열기",64,bottom+139,59,598);
  line(request ? "QR로 신청 현황을 확인하세요" : "QR로 전체 곡을 만나보세요",64,bottom+207,34,596,style?.text ?? "#c1c6dc",500);
  line("송북매니저",64,bottom+334,32,560,accent);
  return encode(canvas);
}
