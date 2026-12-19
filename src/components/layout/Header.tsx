import { StageMotion } from "../StageMotion";
import { isStageBackdrop, type BookBackdrop } from "../../types/bookDesign";
import type { ReactNode } from "react";
import { Music2, Star } from "lucide-react";
import "./BookHeader.css";

interface HeaderProps {
  motion?: boolean;
  backdrop?: BookBackdrop;
  availability?: string;
  accepting?: boolean;
  title?: string;
  description?: string | null;
  totalCount: number;
  favoriteCount: number;
  children?: ReactNode;
}

export function Header({ motion, backdrop, availability, accepting, title = "나의 노래책", description, totalCount, favoriteCount, children }: HeaderProps) {
  return (
    <header className="book-cover">
      {backdrop && isStageBackdrop(backdrop) ? (
        <>
          <img className="book-panorama" src={`/stage/${backdrop}.svg`} alt="" />
          {motion && <StageMotion backdrop={backdrop} />}
        </>
      ) : (
        <div className="book-art" aria-hidden="true">
          <div className="book-vinyl" />
          <div className="book-sleeve">
            <Music2 size="30%" strokeWidth={1.6} />
          </div>
        </div>
      )}
      {availability && <div className="book-state" role="status" data-open={accepting}>{availability}</div>}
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
