import { signatureFor, signatureLooks } from "../utils/signatureLooks";
import { finishStyle } from "../utils/studioFinish";
import { QueueDesigner } from "../components/QueueDesigner";
import { StageStudio } from "../components/StageStudio";
import { BrandEditor, FeaturedSongs } from "../components/BookBrand";
import { channels, channelUrl, cleanBrand } from "../utils/bookBrand";
import { Header } from "../components/layout/Header";
import { useNavigate, useParams } from "react-router-dom";
import "./BookDesignPage.css";
import { useEffect, useRef, useState } from "react";
import { confirmAsync } from "../components/ui/feedback";
import { useFavorites } from "../hooks/useFavorites";
import { ChevronLeft, Check, RotateCcw, LayoutGrid, List, MicVocal, Eye, Palette } from "lucide-react";
import { useAuth } from "../hooks/useAuth";
import { useBookDesign } from "../hooks/useBookDesign";
import { getBookAppearance } from "../utils/bookAppearance";
import { canManageBook } from "../utils/permissions";
import { getChromeCssVars, hasLowTextContrast } from "../utils/color";
import { BOOK_DESIGN_PRESETS, KARAOKE_BOOK_LOOK, STAGE_THEMES, isStageBackdrop } from "../types/bookDesign";
import type { BookDesign, BookDesignPreset } from "../types/bookDesign";
import { PreviewContrastNotice } from "../components/ui/PreviewContrastNotice";
import { SongListItem } from "../components/song/SongListItem";
import type { Song } from "../types/song";

const PRESET_OPTIONS: { value: BookDesignPreset; label: string }[] = [
  { value: "default", label: "기본" },
  { value: "dark", label: "다크" },
  { value: "light", label: "라이트" },
  { value: "minimal", label: "미니멀" },
  { value: "modern", label: "모던" },
];

const SAMPLE_SONGS: Song[] = [
  {
    id: "preview-1",
    ownerId: "preview",
    title: "밤편지",
    artist: "아이유",
    genre: "발라드",
    difficulty: 3,
    tags: [],
    favorite: false,
    createdAt: "",
    updatedAt: "",
  },
  {
    id: "preview-2",
    ownerId: "preview",
    title: "여름 신호",
    artist: "샘플 밴드",
    genre: "팝",
    difficulty: 2,
    tags: [],
    favorite: false,
    createdAt: "",
    updatedAt: "",
  },
];

const COLORS = [
  ["accentColor", "강조색"], ["backgroundColor", "배경색"],
  ["surfaceColor", "카드 표면색"], ["textColor", "텍스트 색상"],
] as const;

export function BookDesignPage({ songs }: { songs: Song[] }) {
  const { ownerId } = useParams();
  const navigate = useNavigate();
  const { profile: currentUser } = useAuth();
  const { design: saved, loading, error, update } = useBookDesign(ownerId, true);
  const { favoriteIds } = useFavorites(ownerId);
  const previewRef = useRef<HTMLElement>(null);
  const [draft, setDraft] = useState<BookDesign | null>(null);
  const [backgroundOnly, setBackgroundOnly] = useState(false);
  const [compare, setCompare] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [complete, setComplete] = useState(false);
  const design = draft ?? saved;
  const [uploading, setUploading] = useState(false);
  const invalidChannel = channels.find(({key}) => design.brand.links[key] && !channelUrl(key, design.brand.links[key]!));
  const changed = (Object.keys(design) as (keyof BookDesign)[]).filter(key => design[key] !== saved[key]);
  const dirty = changed.length > 0;
  const preview = compare ? saved : design;
  const examples = songs.length ? songs : SAMPLE_SONGS;
  const defaultTitle = currentUser?.id === ownerId ? currentUser?.name + "의 노래책" : "노래책";
  const lowContrast = hasLowTextContrast(design.textColor, design.backgroundColor);

  useEffect(() => {
    if (!dirty) return;
    function warn(event: BeforeUnloadEvent) {
      event.preventDefault();
      event.returnValue = true;
    }
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty]);

  function change(values: Partial<BookDesign>) {
    setSaveError(null);
    setDraft(prev => ({ ...(prev ?? saved), ...values }));
    setCompare(false);
    setComplete(false);
  }

  async function discard(leave: boolean) {
    if (dirty && !await confirmAsync({
      title: leave ? "꾸미기를 마칠까요?" : "저장한 디자인으로 되돌릴까요?",
      message: "저장하지 않은 변경 사항이 사라져요.",
      confirmLabel: leave ? "저장하지 않고 나가기" : "변경 사항 버리기",
      tone: "danger",
    })) return;
    setSaveError(null);
    setDraft(null);
    setCompare(false);
    if (leave) navigate(`/books/${ownerId}`);
  }

  async function save() {
    if (saving || uploading || invalidChannel || !dirty || compare) return;
    setSaving(true);
    const patch = Object.fromEntries(changed.map(key => [key, design[key]]));
    if (patch.brand) patch.brand = cleanBrand(design.brand);
    const failure = await update(patch);
    setSaving(false);
    setSaveError(failure);
    if (!failure) {
      setDraft(null);
      setComplete(true);
    }
  }

  if (!canManageBook(currentUser, ownerId)) {
    return <p className="p-10 text-center">이 노래책을 관리할 권한이 없어요.</p>;
  }
  if (loading) return <p className="p-10 text-center" role="status">디자인을 불러오는 중…</p>;
  if (error) return <div className="p-10 text-center">
    <p role="alert">디자인을 불러오지 못했어요. 기존 설정은 그대로예요.</p>
    <button className="mt-3 underline" onClick={() => window.location.reload()}>다시 시도</button>
  </div>;

  return (
    <main className="settings-editor design-studio">
      <div className="studio-top">
        <button disabled={saving || uploading} onClick={() => discard(true)}><ChevronLeft size={16}/>노래책으로</button>
        <button className="preview-jump" onClick={() => previewRef.current?.focus()}>미리보기</button>
        <span role="status">{saving ? "저장 중…" : dirty ? "저장 전" : complete ? "저장 완료" : ""}</span>
        <button disabled={!dirty || saving || uploading} onClick={() => discard(false)}><RotateCcw size={15}/>되돌리기</button>
        <button className="design-save" disabled={!dirty || saving || uploading || !!invalidChannel || compare} onClick={save}><Check size={17}/>저장</button>
        {invalidChannel && <p role="alert" className="basis-full text-red-300">공개 채널 링크에서 {invalidChannel.label} 주소를 수정하거나 비워 주세요.</p>}
        {saveError && <p role="alert" className="basis-full text-red-300">저장하지 못했어요. 변경 내용은 남아 있어요. {saveError}</p>}
      </div>
      <h1 className="page-title">노래책 꾸미기</h1>
      <fieldset className="signature-picker" disabled={saving || uploading}>
        <legend>시그니처 무대</legend>
        <p className="studio-note">배경과 색상, 글꼴을 함께 미리 보세요. 직접 올린 배너와 프로필은 유지돼요. 색상이나 글꼴을 따로 바꾸면 무대 장식이 해제돼요.</p>
        <div>
          {signatureLooks.map(item => <button type="button" key={item.name} aria-pressed={signatureFor(design) === item}
            onClick={()=>change(item.look)} style={{backgroundColor:item.look.backgroundColor,color:item.look.accentColor}}>
            <img src={`/stage/${item.look.backdrop}.svg`} alt=""/>
            <span aria-hidden style={finishStyle(item.finish,item.look.accentColor)}/>
            <strong style={{fontFamily:getBookAppearance({...design,...item.look}).fontFamily}}>{item.name}</strong>
            {signatureFor(design) === item && <Check size={18} aria-hidden/>}
          </button>)}
        </div>
      </fieldset>
      <fieldset disabled={saving || uploading}><StageStudio design={design} change={change}/></fieldset>
      <p className="studio-note">저장하면 노래책과 신청 화면에 반영돼요. OBS는 방송 프리셋에서 ‘내 노래책 디자인’을 선택해 따로 적용하세요.</p>
      <div className="design-grid">
        <fieldset disabled={saving || uploading} className="min-w-0 space-y-4">
          <QueueDesigner design={design} change={change}/>
          <BrandEditor brand={design.brand} songs={songs} change={brand => change({brand})} busy={uploading} onBusy={setUploading}/>
          <section className="stage-collection">
            {design.brand.banner && <p className="studio-note">직접 올린 배너가 표지에 표시돼요. 테마 그림을 보려면 배너를 삭제하세요.</p>}
            <h2>무대 테마 <span>미리보기</span></h2>
            <p className="studio-note">{backgroundOnly ? "아래에서 배경을 선택하세요. 현재 색상과 글꼴은 유지돼요." : "배경과 색상, 글꼴을 함께 바꿔 보세요. 제목과 곡 배치는 유지돼요."}</p>
            <div className="style-choices" role="group" aria-label="테마 적용 범위">
              <button aria-pressed={!backgroundOnly} onClick={() => setBackgroundOnly(false)}>테마 전체</button>
              <button aria-pressed={backgroundOnly} onClick={() => setBackgroundOnly(true)}>배경만 바꾸기</button>
            </div>
            <div className="stage-gallery">
              {STAGE_THEMES.map(({ label, look }) => {
                const active = design.backdrop === look.backdrop && (backgroundOnly || !signatureFor(design));
                return <button key={look.backdrop} type="button" aria-pressed={active}
                  onClick={() => change(backgroundOnly ? { backdrop: look.backdrop } : look)} style={{ borderColor: active ? "#ffcc81" : undefined }}>
                  <img src={`/stage/${look.backdrop}.svg`} alt=""/>
                  <span>{label}{active && <Check size={16}/>}</span>
                </button>;
              })}
            </div>
            {isStageBackdrop(design.backdrop) && <>
              <label className="cursor-pointer">
                <input type="checkbox" className="mr-2 accent-amber-400" checked={design.stageMotion}
                  onChange={event => change({ stageMotion: event.currentTarget.checked })}/>
                노래책에 움직이는 배경 효과 켜기
              </label>
              <p className="studio-note">방문자는 효과를 끌 수 있어요. OBS와 공연 화면에는 적용되지 않아요.</p>
              <p className="motion-accessibility studio-note">이 기기의 동작 줄이기 설정으로 효과를 숨겼어요.</p>
            </>}
          </section>
          <section>
            <h2><Palette size={19}/>스타일</h2>
            <button className="karaoke-look" onClick={() => change(KARAOKE_BOOK_LOOK)}>
              <MicVocal size={21}/>코인노래방 스타일 적용
            </button>
            <h3>색상 프리셋</h3>
            <div className="palette-options">
              {PRESET_OPTIONS.map(({value, label}) => {
                const colors = BOOK_DESIGN_PRESETS[value];
                return <button key={value} aria-label={label + " 색상 프리셋"} aria-pressed={COLORS.every(([key]) => design[key] === colors[key])}
                  onClick={() => change({ preset: value, ...colors })}>
                  <span aria-hidden="true" style={{ background: colors.backgroundColor, color: colors.textColor }}>
                    가<i style={{ background: colors.accentColor }}/>
                  </span>{label}
                </button>;
              })}
            </div>
            <div className="color-options">
              {COLORS.map(([key, label]) => <label key={key}>{label}
                <input type="color" aria-label={label} value={design[key]} onChange={e => change({ [key]: e.target.value })}/>
              </label>)}
            </div>
            <PreviewContrastNotice labels={lowContrast ? ["노래책 글자"] : []}/>
            {lowContrast && <button className="text-sm text-amber-200 underline" onClick={() =>
              change({ textColor: getChromeCssVars(design.backgroundColor)["--book-chrome-text"] })
            }>읽기 좋은 글자색으로 변경</button>}
          </section>
          <section>
            <h2>배경과 글꼴</h2>
            <div className="style-choices" role="group" aria-label="배경 이미지">
              <button aria-pressed={design.backdrop === "none"} onClick={() => change({ backdrop: "none" })}>단색 배경</button>
              <button aria-pressed={design.backdrop === "karaoke"} onClick={() => change({ backdrop: "karaoke" })}>코인노래방 로비</button>
            </div>
            <div className="style-choices" role="group" aria-label="노래책 글꼴">
              {([["default","기본"], ["clean","깔끔한 고딕"], ["serif","차분한 명조"]] as const).map(([font,label]) =>
                <button key={font} aria-pressed={design.font === font} style={{fontFamily: getBookAppearance({...design, font}).fontFamily}}
                  onClick={() => change({font})}>{label}</button>)}
            </div>
          </section>
          <section>
            <h2>첫 화면 공개</h2>
            <label className="cursor-pointer">
              <input type="checkbox" className="mr-2 accent-amber-400" checked={design.isListed}
                onChange={event => change({ isListed: event.currentTarget.checked })}/>
              송북매니저 첫 화면 목록에 표시
            </label>
            <p className="studio-note">끄면 첫 화면과 통합 검색에서 빠져요. 링크를 아는 사람은 계속 노래책을 보고 신청할 수 있어요.</p>
            {design.isListed && songs.length === 0 && <p className="studio-note">곡을 한 곡 이상 등록하면 목록에 나와요.</p>}
          </section>
          <section>
            <h2>표지와 곡 목록</h2>
            <label>노래책 제목
              <input type="text" value={design.title ?? ""} placeholder={defaultTitle} onChange={e => change({title: e.target.value || null})}/>
            </label>
            <label>소개 문구
              <input type="text" value={design.description ?? ""} placeholder="예: 매주 화요일에 만나요" onChange={e => change({description: e.target.value || null})}/>
            </label>
            <div className="style-choices" role="group" aria-label="곡 표시 방식">
              <button aria-pressed={design.songDisplay === "list"} onClick={() => change({songDisplay:"list"})}><List size={17}/>목록형</button>
              <button aria-pressed={design.songDisplay === "card"} onClick={() => change({songDisplay:"card"})}><LayoutGrid size={17}/>카드형</button>
            </div>
          </section>
        </fieldset>
        <aside ref={previewRef} tabIndex={-1} aria-label="노래책 미리보기" className="design-preview">
          <div className="preview-bar">
            <h2><Eye size={18}/>미리보기</h2>
            <div className="style-choices">
              <button disabled={saving || uploading} aria-pressed={!compare} onClick={() => setCompare(false)}>편집 중</button>
              <button disabled={!dirty || saving || uploading} aria-pressed={compare} onClick={() => setCompare(true)}>저장된 모습</button>
            </div>
          </div>
          <div className="book-preview" style={{
            ...getBookAppearance(preview, true),
            ...getChromeCssVars(preview.backgroundColor),
            "--book-accent": preview.accentColor,
            "--book-background": preview.backgroundColor,
            "--book-surface": preview.surfaceColor,
            "--book-text": preview.textColor,
            color: preview.textColor,
          } as React.CSSProperties}>
            <Header finish={signatureFor(preview)?.finish} accent={preview.accentColor} brand={preview.brand} motion={preview.stageMotion} backdrop={preview.backdrop} title={preview.title || defaultTitle} description={preview.description}
              totalCount={examples.length} favoriteCount={songs.length ? songs.filter(s => favoriteIds.has(s.id)).length : 1}/>
            <FeaturedSongs backdrop={preview.backdrop} songs={songs} brand={preview.brand}/>
            <div inert className={preview.songDisplay === "card" ? "preview-cards" : "mt-4 space-y-2"}>
              {examples.slice(0,4).map((song,index) => <SongListItem key={song.id} song={song} trackNumber={index+1}
                isFavorite={songs.length ? favoriteIds.has(song.id) : index === 0} onFavoriteClick={() => {}} onClick={() => {}} onPlayClick={() => {}}
                displayMode={preview.songDisplay}/>)}
            </div>
          </div>
          <p className="studio-note">{songs.length ? "등록한 곡 " + Math.min(4,songs.length) + "곡으로 미리 보고 있어요." : "등록곡이 없어 예시 곡으로 보여드려요."}
            {compare && " 저장하려면 편집 중으로 돌아가세요."}</p>
        </aside>
      </div>
    </main>
  );
}
