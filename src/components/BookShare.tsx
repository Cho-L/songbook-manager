import { useEffect, useRef, useState } from "react";
import { Copy, Download, Share2, X } from "lucide-react";
import { isStageBackdrop, STAGE_THEMES, type BookDesign, type StageBackdrop } from "../types/bookDesign";
import type { Song } from "../types/song";
import { cardStyle, publicBookUrl, publicCard, type CardStyle, type PublicCard } from "../utils/bookShare";
import "./BookShare.css";

type Format = "square" | "portrait" | "qr";
type Theme = StageBackdrop | "banner";

function supportsFile(file: File) {
  try {
    return !!navigator.share && !!navigator.canShare?.({ files: [file] });
  } catch {
    return false;
  }
}

function Artwork({ data, url, request, theme, format, style }: {
  data: PublicCard; url: string; request: boolean; theme: Theme; format: Format; style?: CardStyle;
}) {
  const [result, setResult] = useState<{ src: string; file: File } | null>();
  const [message, setMessage] = useState("");
  const qr = format === "qr";
  useEffect(() => {
    let active = true;
    let src: string | undefined;
    void import("../utils/shareArtwork").then(async ({ makeCard, makeQr }) => {
      if (!active) return;
      const blob = await (qr ? makeQr(url) : makeCard(data, url, request, format === "portrait", theme, style));
      if (!active) return;
      const file = new File([blob], "songbook-" + (request ? "request-" : "") + format + ".png", { type: "image/png" });
      src = URL.createObjectURL(file);
      setResult({ src, file });
    }).catch(() => { if (active) setResult(null); });
    return () => {
      active = false;
      if (src) URL.revokeObjectURL(src);
    };
  }, [data, url, request, theme, format, qr, style]);

  if (!result) return <p role="status">{result === null ? "이미지를 만들지 못했어요. 링크를 복사하거나 다른 형식을 골라 주세요." : "이미지 준비 중…"}</p>;
  const { src, file } = result;
  return <>
    <img className="share-preview" src={src} alt={qr ? "공유용 QR 코드" : "노래책 홍보 카드 미리보기"}/>
    <div className="share-buttons">
      <a href={src} download={file.name}><Download size={16}/>PNG 저장</a>
      {supportsFile(file) && <button onClick={async () => {
        try {
          await navigator.share({ files: [file] });
        } catch (error) {
          if (!(error instanceof DOMException && error.name === "AbortError")) setMessage("PNG를 저장한 뒤 공유해 주세요.");
        }
      }}><Share2 size={16}/>이미지 공유</button>}
    </div>
    {message && <p role="status">{message}</p>}
  </>;
}

function ShareDialog({ id, data, backdrop, style, close }: {
  id: string; data: PublicCard; style: CardStyle; backdrop: BookDesign["backdrop"]; close: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const address = useRef<HTMLTextAreaElement>(null);
  const [personal, setPersonal] = useState(true);
  const [caption, setCaption] = useState(false);
  const [request, setRequest] = useState(false);
  const [format, setFormat] = useState<Format>("portrait");
  const [theme, setTheme] = useState<Theme>(data.banner ? "banner" : isStageBackdrop(backdrop) ? backdrop : "orbit");
  const [notice, setNotice] = useState("");
  const url = publicBookUrl(window.location.origin, id, request)!;
  useEffect(() => { dialog.current?.showModal(); }, []);

  const intro = data.title + (request ? " · 신청곡을 골라 보세요!" : " · 오늘 듣고 싶은 곡을 찾아보세요!");
  const content = caption ? intro + "\n" + url : url;

  async function copy() {
    try {
      await navigator.clipboard.writeText(content);
      setNotice(caption ? "홍보 문구와 링크를 복사했어요." : "링크를 복사했어요.");
    } catch {
      address.current?.select();
      setNotice("선택된 내용을 직접 복사해 주세요.");
    }
  }

  return <dialog className="book-share" aria-labelledby="share-heading" ref={dialog} onClose={close}>
    <div className="share-heading">
      <h2 id="share-heading">노래책 공유</h2>
      <button aria-label="공유 닫기" onClick={() => dialog.current?.close()}><X size={20}/></button>
    </div>
    <div className="share-layout">
      <div>
        <h3>링크와 QR로 열 화면</h3>
        <div className="share-buttons">
          {["노래책", "신청 화면"].map((label,i) => <button key={label} aria-pressed={request === !!i}
            onClick={() => { setRequest(!!i); setNotice(""); }}>{label}</button>)}
        </div>
        <label className="share-caption"><input type="checkbox" checked={caption}
          onChange={e => { setCaption(e.target.checked); setNotice(""); }}/>홍보 문구 포함</label>
        <textarea ref={address} rows={caption ? 5 : 3} aria-label="공유 주소" readOnly value={content} onFocus={e => e.target.select()}/>
        <div className="share-buttons">
          <button onClick={copy}><Copy size={15}/>링크 복사</button>
          {typeof navigator.share === "function" && <button onClick={async () => {
            try {
              await navigator.share({ title: data.title, text: caption ? intro : undefined, url });
            } catch (error) {
              if (!(error instanceof DOMException && error.name === "AbortError")) setNotice("링크를 복사해서 공유해 주세요.");
            }
          }}><Share2 size={15}/>링크 공유</button>}
        </div>
        <p role="status">{notice || (request ? "접수가 마감돼도 같은 주소에서 대기열을 볼 수 있어요." : "검색어와 필터를 제외한 공개 주소예요.")}</p>
        <h3>홍보 이미지</h3>
        <div className="share-buttons">
          {(["portrait", "square", "qr"] as const).map((value,i) => <button key={value} aria-pressed={value === format}
            onClick={() => setFormat(value)}>{["세로 4:5","정사각 1:1","QR만"][i]}</button>)}
        </div>
        {format !== "qr" && <>
          <h3>카드 스타일</h3>
          <div className="share-buttons">
            <button aria-pressed={personal} onClick={() => setPersonal(true)}>
              <span aria-hidden className="share-swatch" style={{background:style.bg, color:style.accent}}/>노래책 색상·글꼴
            </button>
            <button aria-pressed={!personal} onClick={() => setPersonal(false)}>기본 스타일</button>
          </div>
          <h3>카드 배경</h3>
          <div className="share-themes">
            {data.banner && <button aria-label="내 배너" aria-pressed={theme === "banner"} onClick={() => setTheme("banner")}><img src={data.banner} alt=""/></button>}
            {STAGE_THEMES.map(({ label, look }) => <button key={look.backdrop} aria-label={label} title={label}
              aria-pressed={theme === look.backdrop} onClick={() => setTheme(look.backdrop)}>
              <img src={`/stage/${look.backdrop}.svg`} alt=""/>
            </button>)}
          </div>
          <p>공개 프로필과 대표곡을 사용해요. 배경을 바꿔도 원래 노래책은 그대로예요.</p>
        </>}
      </div>
      <div className="share-art">
        <Artwork key={[url,theme,format,personal].join("|")} style={personal ? style : undefined} data={data} url={url} request={request} theme={theme} format={format}/>
      </div>
    </div>
  </dialog>;
}

export function BookShare({ id, title, design, songs }: {
  id: string; title: string; design: BookDesign; songs: Song[];
}) {
  const [snapshot, setSnapshot] = useState<{data: PublicCard; style: CardStyle}>();
  function open() {
    setSnapshot({ data: publicCard(title, design, songs), style: cardStyle(design) });
  }
  if (!publicBookUrl(window.location.origin, id, false)) return null;
  return <>
    <button className="share-open" onClick={open} aria-haspopup="dialog">
      <Share2 size={16} aria-hidden/>공유
    </button>
    {snapshot && <ShareDialog id={id} backdrop={design.backdrop} {...snapshot} close={() => setSnapshot(undefined)}/>}
  </>;
}
