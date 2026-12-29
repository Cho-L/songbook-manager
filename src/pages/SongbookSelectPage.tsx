import { LobbyReadError, readLobby } from "../utils/lobbyRead";
import { InfoLinks } from "./ServiceInfoPage";
import { listedBook, loadListedCards, requestAction } from "../utils/lobbyVisibility";
import { useEffect, useMemo, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { BookOpen, LogIn, LogOut, ShieldCheck, ChevronRight, Music2, Send, Play } from "lucide-react";
import { QuickSearch } from "../components/layout/QuickSearch";
import { acceptingFirst, matchBook } from "../utils/lobbySearch";
import type { SongSummary } from "../types/song";
import { DEFAULT_BOOK_DESIGN } from "../types/bookDesign";
import type { Profile } from "../types/user";
import { profileRepository } from "../services/profileRepository";
import { songRepository } from "../services/songRepository";
import { bookDesignRepository } from "../services/bookDesignRepository";
import { getPublicRequestClient } from "../services/songRequestRepository";
import { useAuth } from "../hooks/useAuth";
import { isSuperAdmin } from "../utils/permissions";
import { SortSelect } from "../components/layout/SortSelect";
import { UpdateNotice } from "../components/layout/UpdateNotice";
import "./SongbookSelectPage.css";

interface BookCardData {
  profile: Pick<Profile, "id" | "name" | "createdAt">;
  songs: SongSummary[];
  songCount: number;
  accentColor: string;
  title: string | null;
  description: string | null;
  /** 이 노래책의 곡 중 가장 최근에 수정된 시각 (곡이 없으면 null) */
  lastUpdatedAt: string | null;
  /** 신청 접수 여부. 확인 중이면 undefined, 확인하지 못했으면 null */
  accepting: boolean | null | undefined;
}

/** 목록이 뜬 뒤 이 시간이 지나면 순서를 바꾸지 않는다. 누르려던 카드가 갑자기 움직이지 않게 한다. */
const REORDER_LIMIT_MS = 1000;

const ACCEPTING_LABEL = { checking: "접수 확인 중", open: "신청 접수 중", closed: "접수 마감", unknown: "접수 상태 미확인" };

function acceptingState({ accepting }: BookCardData): keyof typeof ACCEPTING_LABEL {
  if (accepting === undefined) return "checking";
  return accepting === null ? "unknown" : accepting ? "open" : "closed";
}

/** 실패하거나 늦어도 노래책은 그대로 보여준다. */
async function checkAccepting(bookId: string, parent: AbortSignal): Promise<boolean | null> {
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), 2500);
  try {
    return (await getPublicRequestClient().getQueue(bookId, AbortSignal.any([parent, controller.signal]))).accepting;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

function displayName(book: BookCardData): string {
  return book.title || `${book.profile.name}의 노래책`;
}

function formatDate(iso: string): string {
  const d = new Date(iso);
  return new Intl.DateTimeFormat("ko-KR", { month: "long", day: "numeric" }).format(d);
}

type BookSortOption = "recentUpdate" | "nameAsc" | "nameDesc" | "recentCreated" | "songCountDesc" | "songCountAsc";

const BOOK_SORT_OPTIONS: { value: BookSortOption; label: string }[] = [
  { value: "recentUpdate", label: "최근 수정순" },
  { value: "nameAsc", label: "이름순" },
  { value: "nameDesc", label: "이름 역순" },
  { value: "recentCreated", label: "최근 생성순" },
  { value: "songCountDesc", label: "곡 수 많은순" },
  { value: "songCountAsc", label: "곡 수 적은순" },
];

function sortBooks(books: BookCardData[], sortBy: BookSortOption): BookCardData[] {
  const arr = [...books];
  switch (sortBy) {
    case "nameAsc":
      return arr.sort((a, b) => displayName(a).localeCompare(displayName(b), "ko"));
    case "nameDesc":
      return arr.sort((a, b) => displayName(b).localeCompare(displayName(a), "ko"));
    case "recentCreated":
      return arr.sort((a, b) => b.profile.createdAt.localeCompare(a.profile.createdAt));
    case "songCountDesc":
      return arr.sort((a, b) => b.songCount - a.songCount);
    case "songCountAsc":
      return arr.sort((a, b) => a.songCount - b.songCount);
    case "recentUpdate":
    default:
      return arr.sort((a, b) => {
        const av = a.lastUpdatedAt ?? a.profile.createdAt;
        const bv = b.lastUpdatedAt ?? b.profile.createdAt;
        return bv.localeCompare(av);
      });
  }
}

export function SongbookSelectPage() {
  const navigate = useNavigate();
  const { profile: currentUser, loading: accountLoading, logout } = useAuth();
  const [{ books, sortBy }, setDirectory] = useState<{ books: BookCardData[]; sortBy: BookSortOption }>({
    books: [], sortBy: "recentUpdate",
  });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [incomplete, setIncomplete] = useState(false);
  const [retrying, setRetrying] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [query, setQuery] = useState("");
  useEffect(() => {
    let active = true;
    const controller = new AbortController();
    const retry = () => setRetrying(true);
    Promise.all([
      readLobby("directory", profileRepository.listAdmins, controller.signal, retry),
      readLobby("visibility", bookDesignRepository.lobbyLooks, controller.signal, retry),
    ])
      .then(async ([admins, looks]) => {
        if (!active) return;
        setRetrying(false);
        const shown = admins.filter(profile => {
          const design = looks.get(profile.id);
          return design?.isListed !== false && listedBook(design?.title || profile.name);
        });
        let firstShown: number | undefined;
        function updateCard(card: BookCardData) {
          const now = performance.now();
          firstShown ??= now;
          const reorder = now - firstShown <= REORDER_LIMIT_MS;
          setDirectory(current => {
            const updated = card.accepting === undefined
              ? [...current.books, card]
              : current.books.map(item => item.profile.id === card.profile.id ? card : item);
            return { ...current, books: reorder ? acceptingFirst(sortBooks(updated, current.sortBy)) : updated };
          });
        }
        const { incomplete } = await loadListedCards(
          shown.map(profile => async (): Promise<BookCardData | null> => {
            const design = looks.get(profile.id) ?? DEFAULT_BOOK_DESIGN;
            const signal = AbortSignal.any([controller.signal, AbortSignal.timeout(8000)]);
            const songs = await songRepository.getSummaries(profile.id, signal);
            if (!listedBook(design.title || profile.name, songs.length)) return null;
            return {
              profile, songs, songCount: songs.length,
              accentColor: design.accentColor,
              title: design.title,
              description: design.description,
              lastUpdatedAt: songs.reduce((max, s) => s.updatedAt > max ? s.updatedAt : max, songs[0].updatedAt),
              accepting: undefined,
            };
          }),
          controller.signal,
          card => {
            if (!card) return;
            updateCard(card);
            void checkAccepting(card.profile.id, controller.signal).then(accepting => {
              if (active) updateCard({ ...card, accepting });
            });
          },
        );
        if (active) setIncomplete(incomplete);
      })
      .catch((cause) => {
        controller.abort();
        if (active) setError(cause instanceof LobbyReadError ? cause.message : "노래책 목록을 불러오지 못했어요.");
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
      controller.abort();
    };
  }, [attempt]);

  const visibleBooks = useMemo(() => {
    return books.flatMap((book) => {
      const match = matchBook(displayName(book), book.profile.name, book.songs, query);
      return match ? [{ book, match }] : [];
    });
  }, [books, query]);

  return (
    <div className="karaoke-lobby min-h-screen">
      <div className="mx-auto max-w-6xl px-4 pt-4 pb-14 sm:px-6 lg:px-8">
        {/* 앱 헤더: 브랜드 + 로그인/계정 */}
        <header className="flex items-center justify-between gap-3 pb-4 sm:pb-5">
          <div className="flex items-center gap-2.5 min-w-0">
            <span className="h-9 w-9 shrink-0 rounded-xl bg-[#f0dce5] flex items-center justify-center" aria-hidden="true">
              <Music2 className="h-[17px] w-[17px] text-[#843c69]" />
            </span>
            <span className="text-[14px] font-bold text-[#352134] tracking-tight truncate">송북매니저</span>
          </div>
          {currentUser ? (
            <div className="flex items-center gap-2 sm:gap-3 shrink-0">
              {isSuperAdmin(currentUser) && (
                <button
                  onClick={() => navigate("/admin")}
                  className="flex items-center gap-1.5 text-[13px] text-[#73375e] hover:text-[#51253e] transition-colors focus:outline-none focus-visible:ring-1 focus-visible:ring-amber-400/50 rounded-full px-1"
                >
                  <ShieldCheck className="h-3.5 w-3.5" /> <span className="hidden sm:inline">관리자 페이지</span>
                  <span className="sm:hidden">관리자</span>
                </button>
              )}
              <span className="hidden sm:inline text-[13px] text-[#765c6d] truncate max-w-[10rem]">
                {currentUser.name}님
              </span>
              <button
                onClick={() => logout()}
                className="flex items-center gap-1.5 text-[13px] text-[#59334f] hover:text-[#331729] px-3 min-h-[44px] rounded-full border border-[#dfcbd7] bg-white/70 transition-colors focus:outline-none focus-visible:ring-1 focus-visible:ring-amber-400/50"
              >
                <LogOut className="h-3.5 w-3.5" /> 로그아웃
              </button>
            </div>
          ) : (
            <button
              onClick={() => navigate("/admin/login")}
              className="lobby-action shrink-0 inline-flex items-center gap-1.5 rounded-full px-4 min-h-[44px] text-sm font-semibold"
            >
              <LogIn className="h-3.5 w-3.5" /> 로그인
            </button>
          )}
        </header>

        <section className="lobby-hero" aria-labelledby="lobby-title">
          <div className="lobby-pitch">
            <span className="lobby-kicker">SONGBOOK MANAGER</span>
            <h1 id="lobby-title">신청곡부터 OBS 자막까지<br/>노래 방송을 한곳에서</h1>
            <p>치지직·SOOP 채팅으로 신청곡을 받고<br/>일본어 가사와 한글 발음을 함께 띄워 보세요.</p>
            <div className="lobby-start">
              {currentUser ? (
                <Link to={`/books/${currentUser.id}`} className="lobby-mine">
                  내 노래책 열기 <ChevronRight size={17} aria-hidden />
                </Link>
              ) : !accountLoading && (
                <Link to="/admin/login?mode=signup" className="lobby-mine">
                  무료로 시작하기 <ChevronRight size={17} aria-hidden />
                </Link>
              )}
              <Link to="/broadcast-demo" className="lobby-demo">
                <Play size={15} aria-hidden/>샘플 방송 체험
              </Link>
            </div>
          </div>
          <div className="lobby-caption" aria-label="방송 자막 예시">
            <div><span>자막 예시</span><span>유리빛 밤 · 별빛 밴드</span></div>
            <p lang="ja">夜の向こうへ声を届ける</p>
            <p>요루노 무코오에 코에오 토도케루</p>
          </div>
        </section>

        <section className="mt-6 sm:mt-7" aria-labelledby="lobby-books">
          <div className="lobby-tools">
            <h2 id="lobby-books">신청할 노래책 찾기</h2>
            {!error && books.length > 0 && (
              <span>{query.trim() ? `검색 결과 ${visibleBooks.length}개` : `${books.length}개`}</span>
            )}
            <Link to="/guide"><BookOpen size={16} aria-hidden/>사용 가이드</Link>
            <UpdateNotice className="lobby-news"/>
          </div>
          <p className="text-sm text-[#6e5468]">시청자는 로그인 없이 방송인이나 곡을 검색하고 신청할 수 있어요.</p>
          {loading && !books.length && <p role="status" className="mt-5 text-sm text-[#6e5468]">{retrying ? "노래책 목록에 다시 연결하고 있어요…" : "불러오는 중..."}</p>}
          {(error || incomplete) && <p role="alert" className="mt-5 text-sm text-[#9e2c50]">
            {error ?? (books.length ? "일부 노래책을 불러오지 못했어요." : "노래책을 모두 확인하지 못했어요.")}{" "}
            <button className="underline" type="button" onClick={() => {
              // Recheck visibility as well as songs before listing a previously unavailable book.
              setError(null);
              setRetrying(false);
              setIncomplete(false);
              setLoading(true);
              setDirectory(current => ({ ...current, books: [] }));
              setAttempt(n => n + 1);
            }}>목록 다시 확인</button>
          </p>}

          {!error && books.length > 0 && (
            <div className="lobby-controls mt-4 flex flex-wrap items-center gap-2.5">
              <div className="min-w-[12rem] grow">
                <QuickSearch value={query} onChange={setQuery} label="노래책, 방송인, 곡 제목, 가수 검색" />
              </div>
              <SortSelect value={sortBy} onChange={value => setDirectory(current => ({ sortBy: value, books: acceptingFirst(sortBooks(current.books, value)) }))} options={BOOK_SORT_OPTIONS} ariaLabel="노래책 정렬 기준" />
            </div>
          )}

          {!loading && !error && !incomplete && visibleBooks.length === 0 && (
            <div className="lobby-empty mt-5 p-6" role="status">
              <p className="font-semibold">
                {books.length ? `“${query}”에 맞는 노래책을 찾지 못했어요` : "아직 공개 목록에 표시할 노래책이 없어요"}
              </p>
              {books.length > 0 ? (
                <button type="button" onClick={() => setQuery("")} className="lobby-action mt-3 min-h-[44px] rounded-full px-4 text-sm font-semibold">
                  검색 초기화
                </button>
              ) : currentUser ? (
                <Link className="lobby-mine mt-3" to={`/books/${currentUser.id}/songs/new`}>내 노래책에 곡 추가</Link>
              ) : (
                <button type="button" onClick={() => navigate("/admin/login")} className="lobby-action mt-3 min-h-[44px] rounded-full px-4 text-sm font-semibold">
                  로그인
                </button>
              )}
            </div>
          )}

          {/* 노래책 카드 그리드 */}
          {!error && visibleBooks.length > 0 && (
            <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2 sm:gap-4 lg:grid-cols-3">
              {visibleBooks.map(({ book, match }) => (
                <article key={book.profile.id} className="lobby-room flex min-w-0 flex-col"
                  style={{ "--book-accent": book.accentColor } as React.CSSProperties}>
                  <Link to={`/books/${book.profile.id}${match.search}`} className="lobby-open group flex flex-1 flex-col gap-3 p-5">
                    <div className="flex items-center gap-3">
                      <span className="lobby-record" aria-hidden="true" />
                      <div className="min-w-0 grow">
                        <h3 className="text-lg font-bold text-[#382237] break-words leading-snug">{displayName(book)}</h3>
                        <span className="lobby-status" data-state={acceptingState(book)}>{ACCEPTING_LABEL[acceptingState(book)]}</span>
                        <p className="mt-1 text-xs text-[#73596b]">{book.songCount}곡
                          {book.lastUpdatedAt && ` · 최근 수정 ${formatDate(book.lastUpdatedAt)}`}</p>
                      </div>
                      <ChevronRight aria-hidden className="size-5 shrink-0 text-[#78536d]" />
                    </div>
                    {match.first ? (
                      <div className="lobby-match">
                        <strong>{match.count}곡 일치</strong>
                        <span className="truncate">{match.first.title} · {match.first.artist}</span>
                      </div>
                    ) : book.description && (
                      <p className="line-clamp-2 break-words text-sm text-[#674b60]">{book.description}</p>
                    )}
                  </Link>
                  {book.songCount > 0 && (
                    <Link className="lobby-request" data-state={acceptingState(book)}
                      aria-label={`${displayName(book)} ${requestAction(book.accepting)}`}
                      to={`/books/${book.profile.id}/request${match.search}`}>
                      {book.accepting === true && <Send size={15} aria-hidden />}{requestAction(book.accepting)}
                    </Link>
                  )}
                </article>
              ))}
            </div>
          )}
          {loading && books.length > 0 && <p role="status" className="mt-4 text-sm text-[#6e5468]">다른 노래책을 확인하고 있어요…</p>}
        </section>
        <footer className="mt-8 text-[#513d4d]"><InfoLinks/></footer>
      </div>
    </div>
  );
}
