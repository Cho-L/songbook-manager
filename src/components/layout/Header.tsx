import type { ReactNode } from "react";
import { Music2, Star } from "lucide-react";
import "./BookHeader.css";

interface HeaderProps {
  title?: string;
  description?: string | null;
  totalCount: number;
  favoriteCount: number;
  children?: ReactNode;
}

export function Header({ title = "나의 노래책", description, totalCount, favoriteCount, children }: HeaderProps) {
  return (
    <header className="book-cover">
      <div className="book-art" aria-hidden="true">
        <div className="book-vinyl" />
        <div className="book-sleeve">
          <Music2 size="30%" strokeWidth={1.6} />
        </div>
      </div>
      <div className="book-stats">
        <span><Music2 size={16} aria-hidden /> 전체 {totalCount}곡</span>
        <span><Star size={15} aria-hidden /> 즐겨찾기 {favoriteCount}곡</span>
      </div>
      <h1 className="font-serif">{title}</h1>
      {description && <p>{description}</p>}
      {children && <div className="book-actions">{children}</div>}
    </header>
  );
}
