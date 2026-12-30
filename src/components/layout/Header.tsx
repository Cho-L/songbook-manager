import { finishStyle, type Finish } from "../../utils/studioFinish";
import { ChannelLinks } from "../BookBrand";
import type { BookBrand } from "../../utils/bookBrand";
import { StageMotion } from "../StageMotion";
import { isStageBackdrop, type BookBackdrop } from "../../types/bookDesign";
import type { ReactNode } from "react";
import { Music2, Star } from "lucide-react";
import "./BookHeader.css";

interface HeaderProps {
  finish?: Finish;
  accent?: string;
  brand?: BookBrand;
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

export function Header({ finish, accent, brand, motion, backdrop, availability, accepting, title = "나의 노래책", description, totalCount, favoriteCount, children }: HeaderProps) {
  return (
    <header className="book-cover" data-finish={finish}>
      {finish && accent && <div className="signature-frame" aria-hidden style={finishStyle(finish, accent)}/>}
      {brand?.banner || (backdrop && isStageBackdrop(backdrop)) ? (
        <>
          <img className="book-panorama" src={brand?.banner || `/stage/${backdrop}.svg`} alt="" />
          {motion && backdrop && <StageMotion backdrop={backdrop} />}
        </>
      ) : (
        <div className="book-art" aria-hidden="true">
          <div className="book-vinyl" />
          <div className="book-sleeve">
            <Music2 size="30%" strokeWidth={1.6} />
          </div>
        </div>
      )}
      <div className="brand-identity">
        {brand?.avatar && <img className="brand-avatar" alt="" src={brand.avatar}/>}
        <div>
          {availability && <div className="book-state" role="status" data-open={accepting}>{availability}</div>}
          <div className="book-stats">
            <span><Music2 size={16} aria-hidden /> 전체 {totalCount}곡</span>
            <span><Star size={15} aria-hidden /> 즐겨찾기 {favoriteCount}곡</span>
          </div>
        </div>
      </div>
      {finish && <div className="cover-label" aria-hidden="true">
        <span/> SONGBOOK <span/>
      </div>}
      <h1 className="font-serif">{title}</h1>
      {description && <p>{description}</p>}
      {brand && <ChannelLinks brand={brand}/>}
      {children && <div className="book-actions">{children}</div>}
    </header>
  );
}
