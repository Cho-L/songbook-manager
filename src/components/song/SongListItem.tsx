import { Link } from "react-router-dom";
import { Star, Check, Play } from "lucide-react";
import type { Song } from "../../types/song";
import { DifficultyDots } from "./DifficultyDots";

interface SongListItemProps {
  song: Song;
  trackNumber?: number;
  requestPath?: string;
  requestStatus?: "playing" | "queued" | "pending" | null;
  isFavorite: boolean;
  onClick: () => void;
  selectionMode?: boolean;
  selected?: boolean;
  onToggleSelect?: () => void;
  /** 노래책 디자인 설정의 곡 표시 방식 - 기본은 지금까지의 리스트형 */
  displayMode?: "list" | "card";
  /** 제공하면 리스트/카드에 재생(▶) 바로가기 버튼이 노출됨 */
  onPlayClick?: () => void;
  /** 제공하면 즐겨찾기 별이 실제로 클릭 가능해짐 (선택 모드에서는 항상 숨김) */
  onFavoriteClick?: () => void;
}

/** 리스트형 데스크톱(lg) 컬럼 폭 — 행(SongListItem)과 헤더(SongListHeader)가 같은 값을 써서 수직 정렬을 보장한다. */
const LIST_COL = {
  artist: "lg:w-56",
  key: "lg:w-16",
  difficulty: "lg:w-20",
  actions: "lg:w-52",
};

/** 데스크톱 리스트형 상단의 가벼운 컬럼 헤더 — 카드형/모바일에서는 렌더링하지 않는다(hidden lg:flex). */
export function SongListHeader({ selectionMode = false }: { selectionMode?: boolean }) {
  return (
    <div
      className="hidden lg:flex items-center gap-3 px-4 pb-1 text-[13px] tracking-wide border border-transparent"
      style={{ color: "var(--book-chrome-muted, rgba(255,255,255,0.7))" }}
      aria-hidden="true"
    >
      {selectionMode && <span className="w-5 shrink-0" />}
      <span className="w-9 shrink-0 text-center">#</span>
      <div className="flex-1 min-w-0 flex items-center gap-4">
        <span className="flex-1 min-w-0">제목</span>
        <span className={`shrink-0 ${LIST_COL.artist}`}>가수</span>
      </div>
      <div className="flex items-center gap-3 shrink-0">
        <span className={LIST_COL.key}>Key</span>
        <span className={LIST_COL.difficulty}>난이도</span>
        <span className={LIST_COL.actions} />
      </div>
    </div>
  );
}

function SelectCheckbox({ selected }: { selected: boolean }) {
  return (
    <span
      className="shrink-0 h-5 w-5 rounded-md border flex items-center justify-center"
      style={
        selected
          ? { backgroundColor: "var(--book-accent, #fbbf24)", borderColor: "var(--book-accent, #fbbf24)" }
          : { borderColor: "var(--book-chrome-border, rgba(255,255,255,0.25))" }
      }
      aria-hidden="true"
    >
      {selected && <Check className="h-3.5 w-3.5 text-[color:var(--book-accent-foreground)]" strokeWidth={3} />}
    </span>
  );
}

interface FavoriteStarProps {
  isFavorite: boolean;
  onFavoriteClick?: () => void;
  size: "sm" | "md";
}

/** 즐겨찾기 별 - onFavoriteClick이 있으면 실제 클릭 가능한 토글 버튼, 없으면(예: 미리보기) 읽기전용 표시 */
function FavoriteStar({ isFavorite, onFavoriteClick, size }: FavoriteStarProps) {
  const iconCls = size === "sm" ? "h-3.5 w-3.5" : "h-4 w-4";
  const style = isFavorite
    ? { fill: "var(--book-accent, #fbbf24)", color: "var(--book-accent, #fbbf24)" }
    : { color: "var(--book-chrome-muted, rgba(255,255,255,0.3))" };

  if (!onFavoriteClick) {
    // 읽기전용(예: 클릭 핸들러를 안 넘기는 미리보기) - 즐겨찾기 아니면 아무것도 안 그림
    return isFavorite ? <Star className={iconCls} style={style} /> : null;
  }

  return (
    <button
      type="button"
      onClick={(e) => {
        e.stopPropagation();
        onFavoriteClick();
      }}
      aria-label={isFavorite ? "즐겨찾기 해제" : "즐겨찾기 추가"}
      title={isFavorite ? "즐겨찾기 해제" : "즐겨찾기에 추가"}
      aria-pressed={isFavorite}
      className="p-2 -m-2 rounded-full"
    >
      <Star className={iconCls} style={style} />
    </button>
  );
}

function SongPlayButton({ onPlay }: { onPlay: () => void }) {
  return (
    <button
      type="button"
      onClick={(event) => {
        event.stopPropagation();
        onPlay();
      }}
      aria-label="노래 부르기"
      title="노래 부르기 화면으로"
      className="track-play flex size-11 shrink-0 items-center justify-center rounded-full transition-[filter] duration-150 hover:brightness-110 active:brightness-95 lg:h-9 lg:w-auto lg:gap-1.5 lg:px-3"
      style={{
        backgroundColor: "var(--book-accent, #fbbf24)",
        color: "var(--book-accent-foreground, #14161f)",
      }}
    >
      <Play className="size-4 lg:size-3.5" fill="currentColor" aria-hidden="true" />
      <span className="hidden lg:inline text-[13px] font-semibold">부르기</span>
    </button>
  );
}

export function SongListItem({
  song,
  trackNumber,
  requestPath,
  requestStatus,
  isFavorite,
  onClick,
  selectionMode = false,
  selected = false,
  onToggleSelect,
  displayMode = "list",
  onPlayClick,
  onFavoriteClick,
}: SongListItemProps) {
  const selectedStyle =
    selectionMode && selected
      ? {
          backgroundColor: "color-mix(in srgb, var(--book-accent, #fbbf24) 10%, transparent)",
          borderColor: "color-mix(in srgb, var(--book-accent, #fbbf24) 40%, transparent)",
        }
      : undefined;

  const requestAction = requestPath && !selectionMode && (
    requestStatus ? <span className="track-status">{requestStatus === "playing" ? "재생 중" : requestStatus === "queued" ? "대기 중" : "확인 중"}</span>
      : <Link className="track-request" to={requestPath} onClick={event => event.stopPropagation()}
          aria-label={`${song.title} · ${song.artist} 신청`}>신청</Link>
  );

  const activate = selectionMode ? onToggleSelect : onClick;

  function handleRowKeyDown(event: React.KeyboardEvent<HTMLDivElement>) {
    if (event.target !== event.currentTarget || (event.key !== "Enter" && event.key !== " ")) return;
    event.preventDefault();
    activate?.();
  }

  // 카드형: 세로로 쌓인 독립된 표면 — 정보 밀도보다 개별 곡의 존재감을 우선한다.
  // 제목/아티스트/메타(난이도)/액션(즐겨찾기·재생) 영역이 시각적으로 분리되어 있다.
  if (displayMode === "card") {
    return (
      <div
        onClick={activate}
        role="button"
        tabIndex={0}
        onKeyDown={handleRowKeyDown}
        aria-pressed={selectionMode ? selected : undefined}
        className="min-w-0 text-left rounded-2xl border flex flex-col gap-4 transition-[filter] duration-150 hover:brightness-110 active:brightness-95 w-full h-full p-5 cursor-pointer"
        style={
          selectedStyle ?? {
            backgroundColor: "color-mix(in srgb, var(--book-surface, #ffffff) 6%, transparent)",
            borderColor: "color-mix(in srgb, var(--book-surface, #ffffff) 10%, var(--book-chrome-border))",
          }
        }
      >
        {/* 상단: 선택 체크박스 또는 장르 태그 */}
        <div className="flex items-center justify-between gap-2">
          {trackNumber !== undefined && (
            <span className="text-xs font-semibold tabular-nums text-[color:var(--book-chrome-muted)]" aria-hidden>
              TRACK {String(trackNumber).padStart(2, "0")}
            </span>
          )}
          {selectionMode ? (
            <SelectCheckbox selected={selected} />
          ) : (
            <span
              className="truncate text-xs tracking-wide"
              style={{ color: "var(--book-chrome-muted, rgba(255,255,255,0.3))" }}
            >
              {song.genre}
            </span>
          )}
        </div>

        {/* 제목/아티스트 영역 */}
        <div>
          <div className="text-lg font-semibold leading-snug [overflow-wrap:anywhere]">{song.title}</div>
          <div
            className="text-sm truncate mt-1"
            style={{ color: "var(--book-chrome-muted, rgba(255,255,255,0.5))" }}
          >
            {song.artist}
          </div>
        </div>

        {(song.key || song.difficulty) ? <div
          className="flex items-center gap-3 text-[11px]"
          style={{ color: "var(--book-chrome-muted, rgba(255,255,255,0.35))" }}
        >
          {song.key && <span className="text-[12px] truncate">Key {song.key}</span>}
          <DifficultyDots value={song.difficulty} />
        </div> : null}

        {/* 구분선 + 액션 영역 */}
        <div
          className="flex items-center justify-between pt-3 mt-auto border-t"
          style={{ borderColor: "var(--book-chrome-border)" }}
        >
          {!selectionMode ? (
            <FavoriteStar isFavorite={isFavorite} onFavoriteClick={onFavoriteClick} size="md" />
          ) : (
            <span />
          )}
          {requestAction}
          {onPlayClick && <SongPlayButton onPlay={onPlayClick} />}
        </div>
      </div>
    );
  }

  // 리스트형: 제목은 좁은 화면에서 두 줄, 데스크톱에서는 한 줄로 표시한다.
  return (
    <div
      onClick={activate}
      role="button"
      tabIndex={0}
      onKeyDown={handleRowKeyDown}
      aria-pressed={selectionMode ? selected : undefined}
      className="book-track text-left rounded-xl border px-4 py-3 flex items-center gap-3 transition-[filter] duration-150 hover:brightness-110 active:brightness-95 w-full cursor-pointer"
      style={
        selectedStyle ?? {
          backgroundColor: "var(--book-chrome-surface, rgba(255,255,255,0.04))",
          borderColor: "var(--book-chrome-border, rgba(255,255,255,0.06))",
        }
      }
    >
      {selectionMode && <SelectCheckbox selected={selected} />}
      {trackNumber !== undefined && (
        <span aria-hidden className="track-position hidden lg:block w-9 shrink-0 text-center text-sm tabular-nums text-[color:var(--book-chrome-muted)]">
          {String(trackNumber).padStart(2, "0")}
        </span>
      )}
      {/* 데스크톱(lg)에서는 제목/가수를 별도 컬럼으로 분리 — SongListHeader와 폭 상수를 공유해 수직 정렬 */}
      <div className="track-info min-w-0 flex-1">
        <div className="track-title font-semibold [overflow-wrap:anywhere]">{song.title}</div>
        <div
          className={`track-artist truncate shrink-0 ${LIST_COL.artist}`}
          style={{ color: "var(--book-chrome-muted, rgba(255,255,255,0.45))" }}
        >
          {song.artist}
          {song.genre ? ` · ${song.genre}` : ""}
        </div>
        {(song.key || song.difficulty) ? (
          <div className="track-mobile-meta">
            {song.key && <span className="truncate">Key {song.key}</span>}
            {song.difficulty ? <DifficultyDots value={song.difficulty} /> : null}
          </div>
        ) : null}
      </div>
      <div className="flex items-center gap-3 shrink-0">
        <span
          className={`track-key truncate text-sm ${LIST_COL.key}`}
          style={{ color: "var(--book-chrome-muted, rgba(255,255,255,0.4))" }}
        >
          {song.key || "—"}
        </span>
        <div className={`track-difficulty ${LIST_COL.difficulty}`}>
          {song.difficulty ? <DifficultyDots value={song.difficulty} /> : <span className="opacity-60">—</span>}
        </div>
        <div className={`track-actions flex items-center gap-3 lg:justify-end ${LIST_COL.actions}`}>
          {!selectionMode && (
            <FavoriteStar isFavorite={isFavorite} onFavoriteClick={onFavoriteClick} size="sm" />
          )}
          {requestAction}
          {onPlayClick && <SongPlayButton onPlay={onPlayClick} />}
        </div>
      </div>
    </div>
  );
}
