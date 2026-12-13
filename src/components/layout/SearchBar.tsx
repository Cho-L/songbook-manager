import type { ReactNode } from "react";
import { QuickSearch } from "./QuickSearch";

interface SearchBarProps {
  value: string;
  onChange: (value: string) => void;
  favOnly: boolean;
  onToggleFavOnly: () => void;
  /** 즐겨찾기 필터와 같은 줄(오른쪽)에 놓을 보조 도구 — 선택/정렬처럼 목록을 다루는 컨트롤 */
  actions?: ReactNode;
}

export function SearchBar({
  value,
  onChange,
  favOnly,
  onToggleFavOnly,
  actions,
}: SearchBarProps) {
  return (
    <div
      className="book-tools px-5 lg:px-8 sticky top-0 z-10 backdrop-blur pb-4 pt-2"
      style={{ backgroundColor: "color-mix(in srgb, var(--book-background, #14161F) 95%, transparent)" }}
    >
      <QuickSearch value={value} onChange={onChange} testId="song-search" label="제목, 가수, 장르, 태그 검색" />
      {/* 검색 아래 "도구 줄": 필터 칩(왼쪽) + 선택/정렬(오른쪽)을 한 줄로 묶는다 */}
      <div className="book-filters flex flex-wrap items-center gap-x-2 gap-y-2">
      <button
        type="button"
        onClick={onToggleFavOnly}
        aria-pressed={favOnly}
        className="text-xs px-3 py-1.5 rounded-full border transition-[filter] duration-150 hover:brightness-110 active:brightness-95 aria-pressed:font-semibold"
        style={{
          backgroundColor: "var(--book-chrome-surface, rgba(255,255,255,0.04))",
          borderColor: favOnly ? "var(--book-accent, #fbbf24)" : "var(--book-chrome-border, rgba(255,255,255,0.1))",
          color: favOnly ? "var(--book-chrome-text, #ffffff)" : "var(--book-chrome-muted, rgba(255,255,255,0.5))",
        }}
      >
        ★ 즐겨찾기만 보기
      </button>
      {actions}
      </div>
    </div>
  );
}
