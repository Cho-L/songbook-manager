export interface Song {
  id: string;
  ownerId: string; // 이 노래를 소유한 관리자(Profile.id)
  title: string;
  artist: string;
  composer?: string;
  lyricist?: string;
  genre?: string;
  key?: string;
  bpm?: number;
  difficulty?: number; // 1~5
  lyrics?: string;
  chords?: string;
  memo?: string;
  tags: string[];
  /** 다른 언어/표기의 제목·가수 (검색과 가사 자동 검색에 쓰인다). 예: 이름에게 → ["Dear Name"], 아이유 → ["IU"] */
  titleAliases?: string[];
  artistAliases?: string[];
  favorite: boolean;
  youtubeVideoId?: string; // YouTube MR 영상 ID
  createdAt: string; // ISO 8601
  updatedAt: string; // ISO 8601
}

/** 첫 화면 목록과 검색에만 쓰는 곡 정보. 가사·코드·메모는 크고 필요 없어서 받지 않는다. */
export type SongSummary = Pick<
  Song,
  "id" | "title" | "artist" | "composer" | "lyricist" | "genre" | "tags" | "titleAliases" | "artistAliases" | "updatedAt"
>;

// 폼 입력값: Song에서 서버/시스템이 채우는 필드를 뺀 사용자 입력 부분
export type SongFormInput = Omit<
  Song,
  "id" | "ownerId" | "favorite" | "createdAt" | "updatedAt"
>;

export type SortOption = "recent" | "title" | "artist" | "difficulty" | "favorite";
