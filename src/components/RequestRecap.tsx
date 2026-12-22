import { useEffect, useMemo, useState } from "react";
import { useBookDesign } from "../hooks/useBookDesign";
import { brandKit } from "../utils/brandKit";
import { Download, ImagePlus } from "lucide-react";
import { STAGE_THEMES, type StageBackdrop } from "../types/bookDesign";
import { drawRecap, type RecapData } from "../utils/requestRecap";
import "./RequestRecap.css";

export function RequestRecap({data,bookId}: {data: RecapData; bookId: string}) {
  const broadcast = data.kind==="broadcast";
  const label = broadcast ? "방송 결산" : (data.days === 1 ? "오늘" : "최근 " + data.days + "일") + (data.kind ? " 공연 결산" : " 신청곡 결산");
  const [open, setOpen] = useState(false);
  const [theme, setTheme] = useState<StageBackdrop>("orbit");
  const [vertical, setVertical] = useState(false);
  const [channel, setChannel] = useState("");
  const [logo, setLogo] = useState<File | null>(null);
  const [error, setError] = useState("");
  const {design, loading, error: designError} = useBookDesign(open ? bookId : undefined, true);
  const [accent, setAccent] = useState<string>();
  const [before, setBefore] = useState<{theme: StageBackdrop; channel: string; logo: File | null}>();
  function toggleBrand() {
    if (before) {
      setTheme(before.theme);
      setChannel(before.channel);
      setLogo(before.logo);
      setAccent(undefined);
      setBefore(undefined);
      setError("");
      return;
    }
    const kit = brandKit(design);
    let avatar: File | null = null;
    if (kit.avatar) {
      try {
        const bytes = Uint8Array.from(atob(kit.avatar.split(",")[1]), c => c.charCodeAt(0));
        avatar = new File([bytes], "profile.jpg", {type:"image/jpeg"});
      } catch { /* Ignore malformed saved photos and retain the local logo. */ }
    }
    setBefore({theme,channel,logo});
    setAccent(kit.cardAccent);
    if (kit.theme) setTheme(kit.theme);
    if (kit.title) setChannel(kit.title);
    if (avatar) setLogo(avatar);
    setError("");
  }
  const input = useMemo(() => ({data,theme,vertical,channel,logo,accent}), [data,theme,vertical,channel,logo,accent]);
  const [result, setResult] = useState<{input: typeof input; url: string}>();
  const ready = result?.input === input ? result : undefined;

  useEffect(() => {
    if (!open || error) return;
    let active = true;
    const timer = setTimeout(async () => {
      try {
        const canvas = document.createElement("canvas");
        await drawRecap(canvas,input.data,input.theme,input.vertical,input.channel,input.logo,input.accent);
        if (active) setResult({input, url: canvas.toDataURL("image/png")});
      } catch {
        if (active) setResult({input,url:""});
      }
    },120);
    return () => { active = false; clearTimeout(timer); };
  },[open,input,error]);

  return <div className="recap">
    <button className="recap-toggle" aria-expanded={open} onClick={() => setOpen(!open)}>
      <ImagePlus size={16}/> {open ? "결산 카드 닫기" : broadcast ? "방송 결산 카드 만들기" : data.kind ? "공연 결산 카드 만들기" : "결산 카드 만들기"}
    </button>
    {open && <div className="recap-editor">
      <div>
        <h3>{label}</h3>
        <p>표시할 이름과 로고는 선택 사항이에요. 이미지는 이 기기에서 만들고 직접 저장할 수 있어요.</p>
        <div className="recap-ratio">
          <button disabled={!before && (loading || !!designError)} aria-pressed={!!before} onClick={toggleBrand}>
            {before ? "가져오기 전으로 되돌리기" : "내 노래책 디자인 가져오기"}
          </button>
        </div>
        <p>{designError ? "노래책 디자인을 읽지 못했어요. 아래에서 직접 꾸밀 수 있어요." :
          "저장된 제목·프로필 사진·무대 테마와 강조색을 가져와요. 없는 항목은 현재 설정을 유지해요."}</p>
        <div className="recap-themes" role="group" aria-label="카드 배경">
          {STAGE_THEMES.map(({look,label}) => <button key={look.backdrop} aria-pressed={theme === look.backdrop}
            onClick={() => { setTheme(look.backdrop); setAccent(undefined); }}><img alt="" src={`/stage/${look.backdrop}.svg`}/>{label}</button>)}
        </div>
        <div className="recap-ratio" role="group" aria-label="이미지 비율">
          <button aria-pressed={!vertical} onClick={()=>setVertical(false)}>정사각형 1:1</button>
          <button aria-pressed={vertical} onClick={()=>setVertical(true)}>세로형 4:5</button>
        </div>
        <label>방송 이름<input type="text" maxLength={30} autoComplete="off" placeholder="카드에 넣을 이름" value={channel}
          onChange={e=>setChannel(e.currentTarget.value)}/></label>
        <label>로고 · PNG, JPG, WebP 5MB 이하<span className="recap-file">{logo ? "로고 선택됨 · 다른 이미지로 변경" : "로고 이미지 선택"}<input type="file" accept="image/png,image/jpeg,image/webp"
          onChange={e=>{
            const file = e.currentTarget.files?.[0];
            if (!file) return;
            e.currentTarget.value = "";
            const valid = ["image/png","image/jpeg","image/webp"].includes(file.type) && file.size <= 5*1024*1024;
            setError(valid ? "" : "5MB 이하의 PNG, JPG, WebP 파일을 선택하세요.");
            setLogo(valid ? file : null);
          }}/></span></label>
        {(logo || error) && <button className="underline" onClick={()=>{setLogo(null);setError("");}}>로고 빼기</button>}
        <p>공유 전 곡명과 이름을 확인하세요. 신청자의 닉네임과 채팅은 넣지 않아요.</p>
        {ready?.url && !error && <a className="recap-save" download={`songbook-${broadcast ? "broadcast-"+data.period.slice(0,10) : (data.kind ? "stage-" : "")+data.days+"d"}-${theme}.png`} href={ready.url}>
          <Download size={17}/> PNG 저장 · 1080 × {vertical ? 1350 : 1080}</a>}
      </div>
      <div className="recap-preview">
        {error || ready?.url === "" ? <p role="alert">{error || "카드를 만들 수 없어요. 로고를 빼거나 다른 배경으로 다시 시도해 주세요."}</p> :
          ready ? <img src={ready.url} alt={`${label} 미리보기`}/> : <p role="status">미리보기 준비 중…</p>}
      </div>
    </div>}
  </div>;
}
