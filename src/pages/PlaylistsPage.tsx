import { useState } from "react";
import { confirmAsync, notify } from "../components/ui/feedback";
import { useNavigate, useParams } from "react-router-dom";
import { ChevronLeft, ChevronRight, Plus, Search, Trash2, ListMusic } from "lucide-react";
import { usePlaylists } from "../hooks/usePlaylists";
import { useAuth } from "../hooks/useAuth";
import { useBookDesign } from "../hooks/useBookDesign";
import { getBookAppearance } from "../utils/bookAppearance";
import { canManageBook } from "../utils/permissions";
import "./PlaylistsPage.css";
import { getChromeCssVars, hasLowTextContrast } from "../utils/color";
import { EmptyNotice } from "../components/song/EmptyState";

export function PlaylistsPage() {
  const { ownerId } = useParams();
  const navigate = useNavigate();
  const { profile: currentUser } = useAuth();
  const { playlists, loading, createPlaylist, removePlaylist } = usePlaylists(ownerId);
  const [newName, setNewName] = useState("");
  const [query, setQuery] = useState("");
  const term = query.trim().normalize("NFC").toLowerCase();
  const visible = playlists.filter(p => p.name.normalize("NFC").toLowerCase().includes(term));
  const [creating, setCreating] = useState(false);
  const { design } = useBookDesign(ownerId);
  const bookStyle = {
    "--book-accent": design.accentColor,
    "--book-background": design.backgroundColor,
    "--book-surface": design.surfaceColor,
    "--book-text": design.textColor,
    ...getChromeCssVars(design.backgroundColor),
    ...getBookAppearance(design),
    color: hasLowTextContrast(design.textColor, design.backgroundColor) ? "var(--book-chrome-text)" : design.textColor,
  } as React.CSSProperties;

  const isOwner = canManageBook(currentUser, ownerId);

  async function handleCreate() {
    if (creating || !newName.trim()) return;
    setCreating(true);
    try {
      const created = await createPlaylist(newName.trim());
      setNewName("");
      navigate(`/books/${ownerId}/playlists/${created.id}`);
    } catch (e) {
      notify(e instanceof Error ? e.message : "플레이리스트를 만들지 못했어요. 잠시 후 다시 시도해주세요.", "error");
    } finally {
      setCreating(false);
    }
  }

  async function handleRemove(id: string, name: string) {
    const ok = await confirmAsync({
      title: `"${name}" 플레이리스트를 삭제할까요?`,
      message: "플레이리스트만 사라져요. 안에 담긴 노래 자체는 삭제되지 않아요.",
      confirmLabel: "플레이리스트 삭제",
      tone: "danger",
    });
    if (!ok) return;
    await removePlaylist(id);
    notify(`"${name}" 플레이리스트를 삭제했어요.`);
  }

  return (
    <div className="book-focus pb-16 min-h-screen" style={bookStyle}>
      <div className="max-w-6xl mx-auto">
      <div className="px-5 lg:px-8 pt-5">
        <button
          onClick={() => navigate(`/books/${ownerId}`)}
          className="flex items-center gap-1 py-1.5 text-[13px]"
          style={{ color: "var(--book-chrome-muted, rgba(255,255,255,0.4))" }}
        >
          <ChevronLeft className="h-4 w-4" /> 노래책으로
        </button>
      </div>

      <div className="px-5 lg:px-8 pt-3 pb-4">
        <h1 className="text-[22px] lg:text-[34px] font-semibold font-serif">플레이리스트</h1>
        <p
          className="text-[13px] mt-1"
          style={{ color: "var(--book-chrome-muted, rgba(255,255,255,0.45))" }}
        >
          {isOwner ? "연습곡과 공연곡을 모아 부를 순서를 정해 보세요." : "플레이리스트를 열어 곡과 공연 순서를 확인해 보세요."}
        </p>
      </div>

      {isOwner && (
        <div className="px-5 lg:px-8 flex gap-2 mb-2 lg:max-w-md">
          <input
            aria-label="새 플레이리스트 이름"
            value={newName}
            onChange={(e) => setNewName(e.target.value)}
            onKeyDown={(e) => !e.nativeEvent.isComposing && e.key === "Enter" && handleCreate()}
            placeholder="새 플레이리스트 이름 (예: 공연곡)"
            className="book-input min-w-0 flex-1 rounded-lg border px-3 py-2.5 text-[14px] outline-none"
            style={{
              backgroundColor: "var(--book-chrome-surface, rgba(255,255,255,0.06))",
              borderColor: "var(--book-chrome-border, rgba(255,255,255,0.1))",
              color: "var(--book-chrome-text)",
            }}
          />
          <button
            type="button"
            onClick={handleCreate}
            disabled={creating || !newName.trim()}
            aria-label="플레이리스트 만들기"
            title={newName.trim() ? "플레이리스트 만들기" : "이름을 입력하면 만들 수 있어요"}
            className="px-3 rounded-lg disabled:opacity-40"
            style={{ backgroundColor: "var(--book-accent, #fbbf24)", color: "var(--book-accent-foreground)" }}
          >
            <Plus className="h-4 w-4" strokeWidth={2.5} />
          </button>
        </div>
      )}

      {loading && (
        <p className="px-5 lg:px-8 text-sm mt-6" style={{ color: "var(--book-chrome-muted, rgba(255,255,255,0.4))" }}>
          불러오는 중...
        </p>
      )}

      {!loading && playlists.length === 0 && (
        <EmptyNotice
          icon={<ListMusic className="h-5 w-5" strokeWidth={1.5} />}
          title="아직 플레이리스트가 없어요"
          description={
            isOwner
              ? "위 입력창에 이름을 적고 + 버튼을 눌러 첫 플레이리스트를 만들어보세요"
              : "공개된 플레이리스트가 아직 없어요"
          }
        />
      )}

      {!loading && playlists.length > 0 && (
        <div className="px-5 lg:px-8 mt-3">
          <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
            <span role="status" className="text-sm font-medium">
              {term ? "검색 결과 " + visible.length + "개" : "전체 " + playlists.length + "개"}
            </span>
            <label className="collection-search">
              <Search size={17} aria-hidden/>
              <input type="search" value={query} onChange={e => setQuery(e.target.value)}
                aria-label="플레이리스트 이름 검색" placeholder="플레이리스트 이름 검색"/>
            </label>
          </div>
          {!visible.length && <div className="py-12 text-center">
            <p>일치하는 플레이리스트가 없어요.</p>
            <button className="mt-3 p-2 underline" onClick={() => setQuery("")}>전체 보기</button>
          </div>}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {visible.map(p => {
              const date = new Date(p.createdAt);
              return <div key={p.id} className="collection-item">
                <button className="collection-open" onClick={() => navigate(`/books/${ownerId}/playlists/${p.id}`)}>
                  <span className="collection-disc" aria-hidden="true"/>
                  <span className="flex items-center gap-2 text-sm" style={{color:"var(--book-chrome-muted)"}}>
                    <ListMusic size={18}/>
                    {Number.isFinite(date.getTime()) && date.toLocaleDateString("ko-KR") + " 생성"}
                  </span>
                  <span className="mt-9 flex items-center justify-between gap-3 text-left text-xl font-semibold">
                    <span className="[overflow-wrap:anywhere]">{p.name}</span>
                    <ChevronRight className="shrink-0" size={19}/>
                  </span>
                </button>
                {isOwner && <button className="collection-remove" onClick={() => handleRemove(p.id, p.name)}
                  aria-label={p.name + " 플레이리스트 삭제"} title="플레이리스트 삭제 (확인 후 삭제)">
                  <Trash2 size={16}/>
                </button>}
              </div>;
            })}
          </div>
        </div>
      )}
      </div>
    </div>
  );
}
