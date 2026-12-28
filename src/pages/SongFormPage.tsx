import { SongMetadata } from "../components/song/SongMetadata";
import { scrollToSection } from "../utils/scrollToSection";
import { LyricRowEditor } from "../components/song/LyricRowEditor";
import { useAuth } from "../hooks/useAuth";
import { TranslationEditor } from "../components/song/TranslationEditor";
import "./SongFormPage.css";
import { LyricReader } from "../components/song/LyricReader";
import { confirmAsync } from "../components/ui/feedback";
import { useBookDesign } from "../hooks/useBookDesign";
import { getBookAppearance } from "../utils/bookAppearance";
import { getChromeCssVars, hasLowTextContrast } from "../utils/color";
import { useState } from "react";
import { useLocation, useNavigate, useParams } from "react-router-dom";
import { Check, X, Headphones, AudioLines, SlidersHorizontal, Disc3, ChevronDown } from "lucide-react";
import type { Song, SongFormInput } from "../types/song";
import { SongDiscovery, DiscoveryLyrics } from "../components/song/SongDiscovery";
import { lookupIdentity, type SongChoice } from "../lyrics/songDiscovery";
import { YouTubeSearchPicker } from "../components/song/YouTubeSearchPicker";
import { bookListTarget } from "../utils/bookListNavigation";
import { normalizeLyrics } from "../utils/lyrics";
import { suggestOriginalTitle } from "../lyrics/recordingHints";
import { getSongAliases, parseAliasInput } from "../utils/songAliases";

interface SongFormPageProps {
  loading: boolean;
  songs: Song[];
  onAdd: (input: SongFormInput) => Promise<Song>;
  onUpdate: (id: string, input: SongFormInput) => Promise<Song | null>;
}

interface FormState {
  title: string;
  artist: string;
  composer: string;
  lyricist: string;
  genre: string;
  key: string;
  bpm: string;
  difficulty: string;
  lyrics: string;
  chords: string;
  memo: string;
  tags: string;
  titleAliases: string;
  artistAliases: string;
  youtubeVideoId: string;
}

const emptyForm: FormState = {
  title: "",
  artist: "",
  composer: "",
  lyricist: "",
  genre: "",
  key: "",
  bpm: "",
  difficulty: "",
  lyrics: "",
  chords: "",
  memo: "",
  tags: "",
  titleAliases: "",
  artistAliases: "",
  youtubeVideoId: "",
};

function songToForm(song: Song): FormState {
  return {
    title: song.title,
    artist: song.artist,
    composer: song.composer ?? "",
    lyricist: song.lyricist ?? "",
    genre: song.genre ?? "",
    key: song.key ?? "",
    bpm: song.bpm != null ? String(song.bpm) : "",
    difficulty: song.difficulty != null ? String(song.difficulty) : "",
    lyrics: song.lyrics ?? "",
    chords: song.chords ?? "",
    memo: song.memo ?? "",
    tags: song.tags.join(", "),
    titleAliases: (song.titleAliases ?? []).join(", "),
    artistAliases: (song.artistAliases ?? []).join(", "),
    youtubeVideoId: song.youtubeVideoId ?? "",
  };
}

type FormErrors = Partial<Record<keyof FormState, string>>;

function validate(form: FormState): FormErrors {
  const errors: FormErrors = {};
  if (!form.title.trim()) errors.title = "제목을 입력해주세요";
  if (!form.artist.trim()) errors.artist = "가수를 입력해주세요";
  if (form.bpm && (!Number.isFinite(Number(form.bpm)) || Number(form.bpm) <= 0)) {
    errors.bpm = "BPM은 0보다 큰 숫자로 입력해주세요";
  }
  if (
    form.difficulty &&
    (isNaN(Number(form.difficulty)) ||
      Number(form.difficulty) < 1 ||
      Number(form.difficulty) > 5)
  ) {
    errors.difficulty = "난이도는 1~5 사이 숫자예요";
  }
  return errors;
}

const inputCls =
  "w-full rounded-lg bg-white/[0.06] border border-white/10 px-3 py-2.5 text-[15px] text-white placeholder-white/30 outline-none focus:border-amber-400/50 focus:ring-1 focus:ring-amber-400/30 transition";
const labelCls = "text-sm text-white/85 mb-1.5 block";

export function SongFormPage(props: SongFormPageProps) {
  const { id, ownerId } = useParams();
  const song = props.songs.find(item => item.id === id);
  const navigate = useNavigate();
  if (id && props.loading) return <p role="status" className="p-10 text-center">곡을 불러오는 중…</p>;
  if (id && !song) return <div className="p-10 text-center">
    <p>수정할 곡을 불러오지 못했어요.</p>
    <button className="mt-4 underline" onClick={() => navigate(bookListTarget(ownerId, null))}>노래책으로</button>
  </div>;
  return <SongEditor key={ownerId + "/" + id} songs={props.songs} editingSong={song} onAdd={props.onAdd} onUpdate={props.onUpdate}/>;
}

function SongEditor({ editingSong, songs, onAdd, onUpdate }: Pick<SongFormPageProps, "onAdd" | "onUpdate" | "songs"> & { editingSong?: Song }) {
  const { ownerId } = useParams();
  const { profile: currentUser } = useAuth();
  const navigate = useNavigate();
  const { state } = useLocation();
  const { design } = useBookDesign(ownerId);
  const isEditing = Boolean(editingSong);
  const [initial] = useState(() => editingSong ? songToForm(editingSong) : emptyForm);
  const [form, setForm] = useState(initial);
  const dirty = (Object.keys(form) as (keyof FormState)[]).some(key => form[key] !== initial[key]);
  const previewStyle = {
    ...getBookAppearance(design),
    ...getChromeCssVars(design.backgroundColor),
    "--book-background": design.backgroundColor,
    "--book-accent": design.accentColor,
    "--detail-pron": hasLowTextContrast(design.accentColor, design.backgroundColor) ? "var(--book-chrome-text)" : design.accentColor,
    color: "var(--book-chrome-text)",
  } as React.CSSProperties;
  const [errors, setErrors] = useState<FormErrors>({});
  const [saveError, setSaveError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [showYouTubeSearch, setShowYouTubeSearch] = useState(!editingSong?.youtubeVideoId);

  const [choice, setChoice] = useState<SongChoice>();
  const videoQuery = choice && !form.youtubeVideoId ? lookupIdentity(choice).videoQuery : undefined;
  const [videoTitle, setVideoTitle] = useState("");
  const titleAliases = parseAliasInput(form.titleAliases);
  const aliases = getSongAliases({ title: form.title, artist: form.artist, titleAliases, artistAliases: parseAliasInput(form.artistAliases) });
  const suggestion = videoTitle && titleAliases.length < 10 && form.artist.trim()
    ? suggestOriginalTitle(videoTitle, form.title, [form.artist, ...aliases.artists], aliases.titles)
    : undefined;

  function setField<K extends keyof FormState>(key: K, value: FormState[K]) {
    if (key === "title" || key === "artist") setChoice(undefined);
    if (errors[key]) setErrors(prev => ({ ...prev, [key]: undefined }));
    setSaveError(null);
    setForm((prev) => ({ ...prev, [key]: value }));
  }

  function finishEditing() {
    const playlist = state?.sourcePlaylist;
    if (editingSong && typeof playlist === "string" && /^[a-zA-Z0-9_-]+$/.test(playlist)) {
      navigate(`/books/${ownerId}/playlists/${playlist}`, {
        replace: true, state: { reviewOnly: state.reviewOnly === true },
      });
      return;
    }
    navigate(editingSong ? `/books/${ownerId}/songs/${editingSong.id}` : bookListTarget(ownerId, state), { state });
  }

  async function handleSave() {
    if (saving) return;
    const validationErrors = validate(form);
    setErrors(validationErrors);
    const firstError = Object.keys(validationErrors)[0];
    if (firstError) {
      const field = document.getElementById("editor-" + firstError);
      const section = field?.closest("details");
      if (section) section.open = true;
      field?.focus();
      return;
    }

    const tags = form.tags
      .split(",")
      .map((t) => t.trim())
      .filter(Boolean);

    const input: SongFormInput = {
      title: form.title.trim(),
      artist: form.artist.trim(),
      composer: form.composer.trim() || undefined,
      lyricist: form.lyricist.trim() || undefined,
      genre: form.genre.trim() || undefined,
      key: form.key.trim() || undefined,
      bpm: form.bpm ? Number(form.bpm) : undefined,
      difficulty: form.difficulty ? Number(form.difficulty) : undefined,
      lyrics: form.lyrics ? normalizeLyrics(form.lyrics) : undefined,
      chords: form.chords || undefined,
      memo: form.memo || undefined,
      tags,
      titleAliases: parseAliasInput(form.titleAliases).length ? parseAliasInput(form.titleAliases) : undefined,
      artistAliases: parseAliasInput(form.artistAliases).length ? parseAliasInput(form.artistAliases) : undefined,
      youtubeVideoId: form.youtubeVideoId || undefined,
    };

    setSaving(true);
    setSaveError(null);
    try {
      if (isEditing && editingSong) {
        if (!await onUpdate(editingSong.id, input)) throw new Error("곡을 찾지 못해 저장하지 못했어요.");
        finishEditing();
      } else {
        const created = await onAdd(input);
        navigate(`/books/${ownerId}/songs/${created.id}`, { state });
      }
    } catch (e) {
      setSaveError(e instanceof Error ? e.message : "저장에 실패했어요.");
    } finally {
      setSaving(false);
    }
  }

  async function handleCancel() {
    if (dirty && !await confirmAsync({
      title: "편집을 그만둘까요?",
      message: "저장하지 않은 내용이 사라져요.",
      confirmLabel: "변경 내용 버리기",
      tone: "danger",
    })) return;
    finishEditing();
  }

  return (
    <div className="song-editor">
      <header>
        <h1>{isEditing ? "노래 수정" : "노래 추가"}</h1>
        <button disabled={saving} onClick={handleCancel} aria-label="취소"><X size={16}/>취소</button>
        <button disabled={saving} onClick={handleSave} aria-label="저장"><Check size={18}/>{saving ? "저장 중…" : "저장"}</button>
        {saveError && <p role="alert" className="basis-full text-red-300">{saveError}</p>}
      </header>
      <div className="editor-layout">
        <fieldset disabled={saving} className="min-w-0 space-y-4">
          <section>
            <h2><Disc3/>곡 정보</h2>
            <p className="editor-hint">{isEditing ? "제목과 가수만 입력해도 저장할 수 있어요." : "제목을 입력하면 같은 이름의 곡을 찾아요. 가수를 직접 입력해도 돼요."}</p>
            <div className="lg:grid lg:grid-cols-2 lg:gap-3 lg:space-y-0 space-y-4">
              <div>
                <label htmlFor="editor-title" className={labelCls}>제목 *</label>
                <input aria-label="제목" required placeholder="노래 제목"
                  className={inputCls}
                  id="editor-title" aria-invalid={!!errors.title} aria-describedby={errors.title ? "error-title" : undefined}
                  value={form.title}
                  onChange={(e) => setField("title", e.target.value)}
                />
                {errors.title && (
                  <p id="error-title" role="alert" className="text-sm text-red-300 mt-1">{errors.title}</p>
                )}
              </div>
              <div>
                <label htmlFor="editor-artist" className={labelCls}>가수 *</label>
                <input aria-label="가수" required placeholder="가수 이름"
                  className={inputCls}
                  id="editor-artist" aria-invalid={!!errors.artist} aria-describedby={errors.artist ? "error-artist" : undefined}
                  value={form.artist}
                  onChange={(e) => setField("artist", e.target.value)}
                />
                {errors.artist && (
                  <p id="error-artist" role="alert" className="text-sm text-red-300 mt-1">{errors.artist}</p>
                )}
              </div>
            </div>
            {!isEditing && !choice && (form.lyrics || form.youtubeVideoId) && (
              <p className="editor-hint">이미 입력한 가사나 반주는 그대로 유지돼요. 선택할 곡과 맞는지 확인하세요.</p>
            )}
            {!isEditing && form.title.trim() && (choice ? (
              <div className="mt-3 flex flex-wrap items-center gap-2 text-sm">
                <span className="flex-1 text-amber-200">{choice.title} · {choice.artist}</span>
                <button type="button" className="underline" onClick={async () => {
                  if ((form.lyrics || form.youtubeVideoId) && !await confirmAsync({
                    title: "다른 곡을 찾을까요?",
                    message: "현재 작성 중인 가사와 선택한 반주를 비워요.",
                    confirmLabel: "비우고 다시 찾기", tone: "danger",
                  })) return;
                  setField("lyrics", "");
                  setField("youtubeVideoId", "");
                  setVideoTitle("");
                  setShowYouTubeSearch(true);
                  setChoice(undefined);
                  setField("artist", "");
                }}>다른 곡 찾기</button>
              </div>
            ) : (
              <SongDiscovery key={form.title.trim()} title={form.title.trim()} artist={form.artist}
                songs={songs.filter(s => s.ownerId === ownerId)} onPick={picked => {
                  setField("title", picked.title);
                  setField("artist", picked.artist);
                  setChoice(picked);
                }}/>
            ))}
            {ownerId && form.title.trim() && form.artist.trim() && (
              <SongMetadata key={JSON.stringify([ownerId,form.title,form.artist])} bookId={ownerId}
                song={{ title: form.title, artist: form.artist, bpm: form.bpm ? Number(form.bpm) : undefined,
                  genre: form.genre, titleAliases, artistAliases: parseAliasInput(form.artistAliases) }}
                apply={patch => {
                  if (patch.bpm && !form.bpm) setField("bpm", String(patch.bpm));
                  if (patch.genre && !form.genre.trim()) setField("genre", patch.genre);
                  if (patch.titleAliases && !form.titleAliases.trim()) setField("titleAliases", patch.titleAliases.join(", "));
                  if (patch.artistAliases && !form.artistAliases.trim()) setField("artistAliases", patch.artistAliases.join(", "));
                }} />
            )}
          </section>
          <section id="mr" ref={scrollToSection}>
            <h2><Headphones/>YouTube 반주 <small>선택</small></h2>
            <div>
              {!showYouTubeSearch && form.youtubeVideoId ? (
                <div className="rounded-lg bg-white/[0.04] border border-white/[0.06] px-3 py-2.5 flex items-center justify-between">
                  <span className="text-[13px] text-white/70">
                    현재 지정 영상: {form.youtubeVideoId}
                  </span>
                  <button
                    type="button"
                    onClick={() => setShowYouTubeSearch(true)}
                    className="text-[12px] text-amber-300 shrink-0 ml-3"
                  >
                    영상 변경
                  </button>
                </div>
              ) : (
                <YouTubeSearchPicker
                  key={JSON.stringify([form.title, form.artist, videoQuery])}
                  autoQuery={videoQuery}
                  initialQuery={videoQuery ?? `${form.title} ${form.artist}`.trim()}
                  currentVideoId={form.youtubeVideoId || undefined}
                  onSelect={(videoId, title) => {
                    setVideoTitle(title);
                    setField("youtubeVideoId", videoId);
                    setShowYouTubeSearch(false);
                  }}
                />
              )}
              {aliases.titles.length > 0 && <p className="editor-hint break-words">가사 검색 별칭 · {aliases.titles.join(" / ")}</p>}
              {!showYouTubeSearch && suggestion && (
                <div className="mt-3 rounded-lg border border-current/25 p-3 text-sm">
                  <p>반주 영상에 나온 ‘{suggestion}’이 같은 곡의 제목인가요?</p>
                  <button type="button" className="mt-2 underline underline-offset-4"
                    onClick={() => setField("titleAliases", [form.titleAliases.trim(), suggestion].filter(Boolean).join(", "))}>
                    같은 곡이에요 · 제목 별칭에 추가
                  </button>
                </div>
              )}
            </div>

          </section>
          <section>
            <h2><AudioLines/>가사 <small>선택</small></h2>
            <p className="editor-hint">한 줄씩 붙여 넣으세요. 싱크가 있는 가사도 그대로 사용할 수 있어요.</p>
            <div>
              {choice && !form.lyrics && <DiscoveryLyrics choice={choice} onFill={text => setField("lyrics", text)}/>}
              <textarea aria-label="가사" placeholder="가사를 입력하거나 붙여 넣으세요"
                className={inputCls + " min-h-[160px] lg:min-h-[280px]"}
                value={form.lyrics}
                onChange={(e) => setField("lyrics", e.target.value)}
              />
              <LyricRowEditor raw={form.lyrics} onChange={(value) => setField("lyrics", value)} />
              <TranslationEditor bookId={currentUser && currentUser.id === ownerId ? ownerId : undefined} raw={form.lyrics} onChange={(value) => setField("lyrics", value)} />
            </div>
          </section>
          <details className="editor-more">
            <summary><SlidersHorizontal/>상세 정보 <ChevronDown/></summary>
            <p className="editor-hint">작곡·작사, 장르, 키, BPM, 난이도, 태그, 별칭, 메모, 코드</p>
            <div className="space-y-4">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label htmlFor="editor-composer" className={labelCls}>작곡가</label>
                  <input id="editor-composer" aria-label="작곡가"
                    className={inputCls}
                    value={form.composer}
                    onChange={(e) => setField("composer", e.target.value)}
                  />
                </div>
                <div>
                  <label htmlFor="editor-lyricist" className={labelCls}>작사가</label>
                  <input id="editor-lyricist" aria-label="작사가"
                    className={inputCls}
                    value={form.lyricist}
                    onChange={(e) => setField("lyricist", e.target.value)}
                  />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label htmlFor="editor-genre" className={labelCls}>장르</label>
                  <input id="editor-genre" aria-label="장르"
                    className={inputCls}
                    value={form.genre}
                    onChange={(e) => setField("genre", e.target.value)}
                  />
                </div>
                <div>
                  <label htmlFor="editor-key" className={labelCls}>키</label>
                  <input id="editor-key" aria-label="키"
                    className={inputCls}
                    value={form.key}
                    onChange={(e) => setField("key", e.target.value)}
                  />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label htmlFor="editor-bpm" className={labelCls}>BPM</label>
                  <input aria-label="BPM"
                    className={inputCls}
                    inputMode="numeric"
                    id="editor-bpm" aria-invalid={!!errors.bpm} aria-describedby={errors.bpm ? "error-bpm" : undefined}
                    value={form.bpm}
                    onChange={(e) => setField("bpm", e.target.value)}
                  />
                  {errors.bpm && (
                    <p id="error-bpm" role="alert" className="text-sm text-red-300 mt-1">{errors.bpm}</p>
                  )}
                </div>
                <div>
                  <label htmlFor="editor-difficulty" className={labelCls}>난이도 (1~5)</label>
                  <input aria-label="난이도 (1~5)"
                    className={inputCls}
                    inputMode="numeric"
                    id="editor-difficulty" aria-invalid={!!errors.difficulty} aria-describedby={errors.difficulty ? "error-difficulty" : undefined}
                    value={form.difficulty}
                    onChange={(e) => setField("difficulty", e.target.value)}
                  />
                  {errors.difficulty && (
                    <p id="error-difficulty" role="alert" className="text-sm text-red-300 mt-1">{errors.difficulty}</p>
                  )}
                </div>
              </div>
              <div>
                <label htmlFor="editor-tags" className={labelCls}>태그 (쉼표로 구분)</label>
                <input id="editor-tags" aria-label="태그 (쉼표로 구분)"
                  className={inputCls}
                  value={form.tags}
                  onChange={(e) => setField("tags", e.target.value)}
                  placeholder="발라드, 연습곡"
                />
              </div>

              <div>
                <label htmlFor="editor-titleAliases" className={labelCls}>제목 별칭 (다른 언어/표기, 쉼표로 구분)</label>
                <input id="editor-titleAliases" aria-label="제목 별칭"
                  className={inputCls}
                  value={form.titleAliases}
                  onChange={(e) => setField("titleAliases", e.target.value)}
                  placeholder="Dear Name, 愛称"
                />
              </div>
              <div>
                <label htmlFor="editor-artistAliases" className={labelCls}>가수 별칭 (쉼표로 구분)</label>
                <input id="editor-artistAliases" aria-label="가수 별칭"
                  className={inputCls}
                  value={form.artistAliases}
                  onChange={(e) => setField("artistAliases", e.target.value)}
                  placeholder="IU, 이지은"
                />
              </div>

              <div className="lg:grid lg:grid-cols-2 lg:gap-3 space-y-4 lg:space-y-0">
                <div>
                  <label htmlFor="editor-memo" className={labelCls}>공개 메모 · 방문자에게 보여요</label>
                  <p className="editor-hint" id="memo-privacy">연락처, 방송 키, 개인 기록을 넣지 마세요. 목록에서 숨긴 노래책도 링크로 볼 수 있어요.</p>
                  <textarea id="editor-memo" aria-describedby="memo-privacy"
                    className={inputCls + " min-h-[70px]"}
                    value={form.memo}
                    onChange={(e) => setField("memo", e.target.value)}
                  />
                </div>
                <div>
                  <label htmlFor="editor-chords" className={labelCls}>코드</label>
                  <textarea id="editor-chords" aria-label="코드"
                    className={inputCls + " min-h-[70px] lg:min-h-[80px] font-mono"}
                    value={form.chords}
                    onChange={(e) => setField("chords", e.target.value)}
                  />
                </div>
              </div>
            </div>
          </details>
        </fieldset>
        <aside aria-label="곡 미리보기" style={previewStyle}>
          <div className="editor-caption"><Disc3 size={17}/>실시간 미리보기</div>
          <h2>{form.title.trim() || "노래 제목"}</h2>
          <p>{form.artist.trim() || "가수 이름"}</p>
          <div className="editor-chips">
            <span>{form.youtubeVideoId ? "MR 지정됨" : "MR 없음"}</span>
            {form.key.trim() && <span>Key {form.key}</span>}
            {form.bpm && !validate(form).bpm && <span>{form.bpm} BPM</span>}
            {form.tags.split(",").map(t => t.trim()).filter(Boolean).map((t,i) => <span key={i}>#{t}</span>)}
          </div>
          {form.lyrics.trim() ? <LyricReader lyrics={normalizeLyrics(form.lyrics)}/> :
            <div className="editor-empty"><AudioLines size={36}/>가사를 입력하면 여기에 표시돼요.</div>}
        </aside>
      </div>
    </div>
  );
}
