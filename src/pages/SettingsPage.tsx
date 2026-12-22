import { FONT_SIZE_ORDER, CHORDS_SCALE_CLASS, LYRICS_SCALE_CLASS, LYRICS_FONT_FAMILY_CLASS } from "../utils/readingStyle";
import { useNavigate } from "react-router-dom";
import { ChevronLeft } from "lucide-react";
import { useAuth } from "../hooks/useAuth";
import { usePreferences } from "../hooks/usePreferences";
import type { FontFamily, FontSize, PageSize, Theme } from "../types/preferences";
import { hasLowTextContrast } from "../utils/color";
import { PreviewContrastNotice } from "../components/ui/PreviewContrastNotice";
import { THEME_PRESETS } from "../types/preferences";

const FONT_SIZE_OPTIONS: { value: FontSize; label: string }[] = [
  { value: "sm", label: "작게" },
  { value: "md", label: "보통" },
  { value: "lg", label: "크게" },
  { value: "xl", label: "아주 크게" },
];
const FONT_FAMILY_OPTIONS: { value: FontFamily; label: string }[] = [
  { value: "system", label: "기본 (산세리프)" },
  { value: "serif", label: "세리프" },
  { value: "mono", label: "고정폭" },
];
const THEME_OPTIONS: { value: Theme; label: string }[] = [
  { value: "dark", label: "어두운 테마" },
  { value: "light", label: "밝은 테마" },
];
const PAGE_SIZE_OPTIONS: PageSize[] = [20, 30, 50];

export function SettingsPage() {
  const navigate = useNavigate();
  const { profile: currentUser } = useAuth();
  const { preferences, error, update } = usePreferences(currentUser?.id);

  if (!currentUser) {
    return (
      <div className="max-w-md mx-auto px-5 pt-10 text-center text-[#b7bccb] text-sm">
        로그인 후 이용할 수 있어요.
      </div>
    );
  }

  const labelCls = "text-sm font-medium mb-2 block";
  const selectCls =
    "w-full rounded-lg bg-white/[0.06] border border-white/10 px-3 py-2.5 text-[14px] text-white outline-none focus:border-amber-400/50";

  return (
    <div className="settings-editor reading-settings max-w-3xl mx-auto min-h-screen px-5 lg:px-8 pt-8 pb-16">
      <button
        onClick={() => navigate(-1)}
        className="flex items-center gap-1 py-1.5 text-[13px] text-[#b7bccb] hover:text-white/70"
      >
        <ChevronLeft className="h-4 w-4" /> 뒤로가기
      </button>
      <h1 className="page-title mt-4">내 설정</h1>
      <p className="mt-2 text-sm text-[#c8cdda]">내 계정에서 보는 화면을 조정해요. 변경하면 자동으로 저장돼요.</p>
      {error && (
        <p className="text-[13px] text-red-400 mt-3">
          {error} — 값은 화면에만 보이고 저장은 안 됐을 수 있어요.
        </p>
      )}

      <section className="reading-panel">
        <h2>가사와 코드</h2>
        <p>노래 부르기 화면의 기본값이에요. 노래하는 중에 조절한 크기는 그때만 적용돼요.</p>
        <div className="mt-4 grid gap-4 sm:grid-cols-2">
          <div>
            <label className={labelCls}>가사 글자 크기</label>
            <select aria-label="가사 글자 크기 (노래 부르기 화면 기본값)"
              className={selectCls}
              value={preferences.lyricsFontSize}
              onChange={(e) => update({ lyricsFontSize: e.target.value as FontSize })}
            >
              {FONT_SIZE_OPTIONS.map((o) => (
                <option key={o.value} value={o.value} className="bg-[#14161F]">
                  {o.label}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className={labelCls}>코드 글자 크기</label>
            <select aria-label="코드 글자 크기"
              className={selectCls}
              value={preferences.chordsFontSize}
              onChange={(e) => update({ chordsFontSize: e.target.value as FontSize })}
            >
              {FONT_SIZE_OPTIONS.map((o) => (
                <option key={o.value} value={o.value} className="bg-[#14161F]">
                  {o.label}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className={labelCls}>폰트</label>
            <select aria-label="폰트"
              className={selectCls}
              value={preferences.fontFamily}
              onChange={(e) => update({ fontFamily: e.target.value as FontFamily })}
            >
              {FONT_FAMILY_OPTIONS.map((o) => (
                <option key={o.value} value={o.value} className="bg-[#14161F]">
                  {o.label}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className={labelCls}>테마</label>
            <select aria-label="테마"
              className={selectCls}
              value={preferences.theme}
              onChange={(e) => {
                const theme = e.target.value as Theme;
                // 테마는 배경/가사/코드 색상 프리셋을 한 번에 적용하는 트리거다.
                // 적용 후에는 아래 색상 선택기로 각자 다시 자유롭게 바꿀 수 있다.
                update({ theme, ...THEME_PRESETS[theme] });
              }}
            >
              {THEME_OPTIONS.map((o) => (
                <option key={o.value} value={o.value} className="bg-[#14161F]">
                  {o.label}
                </option>
              ))}
            </select>
          </div>
          <p className="sm:col-span-2 text-[13px] text-[#c8cdda]">테마를 바꾸면 아래 세 색상이 초기화돼요. 색은 각각 다시 조정할 수 있어요.</p>
          <div className="grid grid-cols-3 gap-3 sm:col-span-2">
            <div>
              <label className={labelCls}>배경색</label>
              <input aria-label="배경색"
                type="color"
                value={preferences.backgroundColor}
                onChange={(e) => update({ backgroundColor: e.target.value })}
                className="w-full h-10 rounded-lg bg-white/[0.06] border border-white/10 cursor-pointer"
              />
            </div>
            <div>
              <label className={labelCls}>가사 색상</label>
              <input aria-label="가사 색상"
                type="color"
                value={preferences.lyricsColor}
                onChange={(e) => update({ lyricsColor: e.target.value })}
                className="w-full h-10 rounded-lg bg-white/[0.06] border border-white/10 cursor-pointer"
              />
            </div>
            <div>
              <label className={labelCls}>코드 색상</label>
              <input aria-label="코드 색상"
                type="color"
                value={preferences.chordsColor}
                onChange={(e) => update({ chordsColor: e.target.value })}
                className="w-full h-10 rounded-lg bg-white/[0.06] border border-white/10 cursor-pointer"
              />
            </div>
          </div>

          <div className="sm:col-span-2">
            <p className="text-sm font-medium mb-2">미리보기</p>
            <PreviewContrastNotice labels={[
              ...(hasLowTextContrast(preferences.lyricsColor, preferences.backgroundColor) ? ["가사"] : []),
              ...(hasLowTextContrast(preferences.chordsColor, preferences.backgroundColor) ? ["코드"] : []),
            ]} />
            <div className="rounded-xl border border-white/10 p-4" style={{ backgroundColor: preferences.backgroundColor }}>
              <p className={`font-mono mb-1 ${CHORDS_SCALE_CLASS[FONT_SIZE_ORDER.indexOf(preferences.chordsFontSize)]}`} style={{ color: preferences.chordsColor }}>C  G  Am  F</p>
              <p className={`${LYRICS_SCALE_CLASS[FONT_SIZE_ORDER.indexOf(preferences.lyricsFontSize)]} ${LYRICS_FONT_FAMILY_CLASS[preferences.fontFamily]}`} style={{ color: preferences.lyricsColor }}>오늘도 노래를 불러요</p>
            </div>
          </div>

        </div>
      </section>
      <section className="reading-panel">
        <h2>노래 목록</h2>
        <div className="mt-3 max-w-xs">
          <label className={labelCls}>노래 목록 페이지당 곡 수</label>
          <select aria-label="노래 목록 페이지당 곡 수"
            className={selectCls}
            value={preferences.pageSize}
            onChange={(e) => update({ pageSize: Number(e.target.value) as PageSize })}
          >
            {PAGE_SIZE_OPTIONS.map((n) => (
              <option key={n} value={n} className="bg-[#14161F]">
                {n}곡
              </option>
            ))}
          </select>
        </div>
      </section>
      <section className="reading-panel" data-testid="settings-where">
        <h2>다른 화면 설정</h2>
        <p>노래책 꾸미기는 방문자에게도 보여요. 곡별 가사와 MR은 곡 상세에서 수정하세요.</p>
        <div className="mt-3 flex flex-wrap gap-3">
          <button onClick={() => navigate(`/books/${currentUser.id}/design`)}>노래책 꾸미기</button>
          <button onClick={() => navigate(`/books/${currentUser.id}/overlay-settings`)}>방송 오버레이</button>
        </div>
      </section>
    </div>
  );
}
