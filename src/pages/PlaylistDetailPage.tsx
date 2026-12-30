import "./PlaylistDetailPage.css";
import { usePreflight, useSavedLyricsDesign } from "../hooks/usePreflight";
import { moveTrack } from "../utils/playlistPrep";
import { readBroadcastPrepPreferences } from "../utils/broadcastPrepPreferences";
import { searchSongs } from "../utils/search";
import type { Song } from "../types/song";
import { useEffect, useMemo, useState } from "react";
import { confirmAsync, notify } from "../components/ui/feedback";
import { useLocation, useNavigate, useParams } from "react-router-dom";
import { ChevronLeft, ChevronUp, ChevronDown, GripVertical, Play, X, Plus, Check, ListMusic, CircleCheck, CircleMinus, MicVocal, Headphones, Pencil } from "lucide-react";
import { EmptyNotice } from "../components/song/EmptyState";
import { usePlaylistSongIds } from "../hooks/usePlaylists";
import { useAuth } from "../hooks/useAuth";
import { useBookDesign } from "../hooks/useBookDesign";
import { getBookAppearance } from "../utils/bookAppearance";
import { canManageBook } from "../utils/permissions";
import { getChromeCssVars, hasLowTextContrast } from "../utils/color";
import { playlistRepository } from "../services/playlistRepository";
import type { Playlist } from "../types/playlist";

interface Props { songs: Song[]; loading: boolean; error: string | null }

export function PlaylistDetailPage(props: Props) {
  const { ownerId, playlistId } = useParams();
  return <Setlist key={ownerId + "/" + playlistId} {...props} />;
}

function Setlist({ songs, loading: songsLoading, error }: Props) {
  const { ownerId, playlistId } = useParams();
  const navigate = useNavigate();
  const { profile: currentUser } = useAuth();
  const { state } = useLocation();
  const [reviewOnly, setReviewOnly] = useState(state?.reviewOnly === true);
  const [query, setQuery] = useState("");
  const [removing, setRemoving] = useState(false);
  const { songIds, loading: idsLoading, failed, saving, removeSong, reorder, reload } = usePlaylistSongIds(playlistId);
  const [playlist, setPlaylist] = useState<Playlist | null>();
  const [showAddPicker, setShowAddPicker] = useState(false);
  const [picking, setPicking] = useState<Set<string>>(new Set());
  const [adding, setAdding] = useState(false);
  const [draggedIndex, setDraggedIndex] = useState<number | null>(null);
  const [dragOverIndex, setDragOverIndex] = useState<number | null>(null);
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

  const isOwner = playlist?.ownerId === ownerId && canManageBook(currentUser, ownerId);
  const loading = songsLoading || idsLoading || playlist === undefined;
  const busy = loading || adding || saving || removing;

  useEffect(() => {
    if (!playlistId) return;
    let alive = true;
    playlistRepository.getById(playlistId).then(
      value => { if (alive) setPlaylist(value); },
      () => { if (alive) setPlaylist(null); },
    );
    return () => { alive = false; };
  }, [playlistId]);

  const byId = useMemo(() => new Map(songs.map(song => [song.id, song])), [songs]);
  const savedDesign = useSavedLyricsDesign(isOwner ? ownerId : undefined);
  const { inspect, toggle } = usePreflight(savedDesign);
  const checks = useMemo(() => songIds.flatMap(id => {
    const song = byId.get(id);
    return song ? [inspect(song)] : [];
  }), [songIds, byId, inspect]);
  const availableSongs = useMemo(() => {
    const included = new Set(songIds);
    return songs.filter(song => !included.has(song.id));
  }, [songIds, songs]);
  const matches = showAddPicker ? searchSongs(availableSongs, query) : [];
  const followUps = useMemo(() => new Set(
    ownerId && currentUser?.id === ownerId && isOwner
      ? readBroadcastPrepPreferences(ownerId).followUps.map(item => item.songId)
      : []
  ), [currentUser?.id, ownerId, isOwner]);
  const needsReview = checks.filter(item => item.issues.length || followUps.has(item.song.id));
  const total = checks.length;
  const ready = total - needsReview.length;
  const filtered = reviewOnly && needsReview.length > 0;
  const canMove = isOwner && !busy && !filtered && total === songIds.length;
  const base = `/books/${ownerId}`;
  const concert = `${base}/playlists/${playlistId}/concert`;

  function rehearse(start?: string) {
    const params = new URLSearchParams({ rehearsal: "1", from: "playlist" });
    if (start) params.set("start", start);
    navigate(concert + "?" + params, { state: { reviewOnly: filtered } });
  }

  async function startConcert() {
    if (!total || busy) return;
    if (needsReview.length && !await confirmAsync({
      title: `공연 전 ${needsReview.length}곡을 확인해 주세요`,
      message: `반주·자막·싱크 점검이나 리허설에서 다시 확인할 곡이 있어요. 그대로 시작하면 전체 ${total}곡을 첫 곡부터 진행해요.`,
      confirmLabel: "그대로 시작",
      cancelLabel: "확인할 곡 보기",
    })) {
      setReviewOnly(true);
      return;
    }
    try {
      await document.documentElement.requestFullscreen?.();
    } catch {
      // 전체화면 진입 실패는 치명적이지 않음 — 그냥 일반 화면으로 진행
    }
    navigate(concert);
  }

  async function moveSong(fromIndex: number, toIndex: number) {
    if (!canMove) return;
    const newOrder = moveTrack(songIds, fromIndex, toIndex);
    if (newOrder === songIds) return;
    try {
      await reorder(newOrder);
    } catch (e) {
      console.error("플레이리스트 순서 저장 실패:", e);
      notify("순서를 저장하지 못해서 이전 순서로 되돌렸어요.", "error");
    }
  }

  function handleDragStart(index: number) {
    if (!canMove) return;
    setDraggedIndex(index);
  }

  function handleDragOver(e: React.DragEvent, index: number) {
    if (draggedIndex === null) return;
    e.preventDefault();
    e.dataTransfer.dropEffect = "move";
    if (dragOverIndex !== index) setDragOverIndex(index);
  }

  function handleDrop(e: React.DragEvent, index: number) {
    e.preventDefault();
    if (draggedIndex !== null) {
      moveSong(draggedIndex, index);
    }
    setDraggedIndex(null);
    setDragOverIndex(null);
  }

  function handleDragEnd() {
    setDraggedIndex(null);
    setDragOverIndex(null);
  }

  function togglePick(songId: string) {
    setPicking((prev) => {
      const next = new Set(prev);
      if (next.has(songId)) {
        next.delete(songId);
      } else {
        next.add(songId);
      }
      return next;
    });
  }

  async function handleAddPicked() {
    if (!playlistId || busy || !isOwner) return;
    const ids = [...picking];
    if (ids.length === 0) return;
    setAdding(true);
    let succeeded = 0;
    let failed = 0;
    for (const songId of ids) {
      try {
        await playlistRepository.addSong(playlistId, songId);
        succeeded++;
      } catch (e) {
        console.error("플레이리스트 곡 추가 실패:", e);
        failed++;
      }
    }
    try {
      await reload();
    } catch {
      notify("추가 결과를 불러오지 못했어요. 새로고침해 주세요.", "error");
      return;
    } finally {
      setAdding(false);
    }
    setQuery("");
    setPicking(new Set());
    setShowAddPicker(false);
    if (failed > 0) {
      notify(`노래 ${ids.length}곡 중 ${succeeded}곡을 추가했고, ${failed}곡은 추가하지 못했어요.`, "error");
    } else {
      notify(`노래 ${succeeded}곡을 플레이리스트에 추가했어요.`);
    }
  }

  async function remove(song: Song) {
    if (busy || !isOwner || !await confirmAsync({
      title: `‘${song.title}’을 플레이리스트에서 뺄까요?`,
      message: "노래책에는 그대로 남아요.",
      confirmLabel: "목록에서 빼기",
    })) return;
    setRemoving(true);
    try {
      await removeSong(song.id);
    } catch {
      notify("곡을 빼지 못했어요. 다시 시도해 주세요.", "error");
    } finally {
      setRemoving(false);
    }
  }

  const unavailable = error || failed || !playlist || playlist.ownerId !== ownerId || total !== songIds.length;
  return (
    <main className="book-focus setlist" style={bookStyle}>
      <button className="setlist-back" onClick={() => navigate(`${base}/playlists`)}>
        <ChevronLeft size={16}/>플레이리스트 목록으로
      </button>
      {loading ? <p role="status">곡을 불러오는 중…</p> : unavailable ? (
        <div role="alert">플레이리스트 전체를 불러오지 못했어요.
          <button className="ml-3 underline" onClick={() => window.location.reload()}>다시 시도</button>
        </div>
      ) : (
        <div className="setlist-grid">
          <aside>
            <div className="setlist-cover">
              <span><ListMusic size={18}/>플레이리스트 · {total}곡</span>
              <h1 className="font-serif">{playlist.name}</h1>
              {total > 0 && <>
                <button className="setlist-primary" disabled={busy} onClick={startConcert}><MicVocal size={18}/>공연 모드로 시작</button>
                <button disabled={busy} onClick={() => navigate(`${base}/songs/${checks[0].song.id}/sing?playlist=${playlistId}`)}>
                  <Play size={16}/>순서대로 부르기
                </button>
                {isOwner && <button disabled={busy} onClick={() => rehearse()}>
                  <Headphones size={17}/>리허설 · OBS 송출 꺼짐
                </button>}
              </>}
            </div>
            {total > 0 && <section className="setlist-check">
              <h2>공연 전 점검 <span>{ready} / {total}곡</span></h2>
              <progress value={ready} max={total} aria-label="점검을 마친 곡"/>
              {([["MR 등록", "mr"], ["가사 등록", "lyrics"], ["전체 가사 싱크", "synced"]] as const).map(([label,key]) =>
                <div key={key}>{label}<strong>{checks.filter(row => row[key]).length}곡</strong></div>)}
              {checks.some(({song}) => followUps.has(song.id)) && <div>리허설에서 표시한 곡<strong>{checks.filter(({song}) => followUps.has(song.id)).length}곡</strong></div>}
              <p>이 브라우저에서 찾은 가사도 점검해요. 실제 재생은 직접 확인해 주세요. {isOwner && <>{savedDesign && savedDesign !== "error" ? "저장한 자막 설정 기준이에요." : "저장한 설정 미확인 · 자막 공백 제외"} 외부 반주 확인은 이 화면에서만 유지돼요.</>}</p>
            </section>}
          </aside>
          <section className="setlist-body">
            <div className="setlist-toolbar">
              <h2>공연 순서</h2>
              {isOwner && <button disabled={busy} aria-expanded={showAddPicker} onClick={() => setShowAddPicker(!showAddPicker)}>
                {showAddPicker ? <><X size={16}/>닫기</> : <><Plus size={16}/>노래 추가</>}
              </button>}
            </div>
            {isOwner && showAddPicker && <div className="setlist-picker">
              {!availableSongs.length ? <p>노래책에서 더 추가할 곡이 없어요.</p> : <>
                <input type="search" placeholder="제목이나 가수로 찾기" aria-label="추가할 노래 검색" value={query} onChange={e => setQuery(e.target.value)}/>
                <div>
                  {!matches.length && <p>일치하는 곡이 없어요.</p>}
                  {matches.map(song => <button key={song.id} disabled={busy} aria-pressed={picking.has(song.id)} onClick={() => togglePick(song.id)}>
                    {picking.has(song.id) ? <Check size={16}/> : <Plus size={16}/>}
                    {song.title} · {song.artist}
                  </button>)}
                </div>
                <button className="setlist-primary" disabled={busy || !picking.size} onClick={handleAddPicked}>
                  {adding ? "추가 중…" : `${picking.size}곡 추가`}
                </button>
              </>}
            </div>}
            {!total ? <EmptyNotice icon={<ListMusic/>} title="아직 곡이 없어요"
              description={isOwner ? "노래 추가를 눌러 첫 곡을 담아 보세요." : "아직 공연 순서가 정해지지 않았어요."}/> : <>
              <div className="setlist-filters" role="group" aria-label="공연 순서 필터">
                <button aria-pressed={!filtered} onClick={() => setReviewOnly(false)}>전체 {total}곡</button>
                <button aria-pressed={filtered} disabled={!needsReview.length} onClick={() => setReviewOnly(true)}>확인 필요 {needsReview.length}곡</button>
                <span role="status">{saving ? "순서 저장 중…" : filtered ? "공연은 전체 곡 순서대로 진행돼요." : isOwner ? "드래그하거나 화살표로 순서를 바꾸세요." : ""}</span>
              </div>
              <ol>
                {checks.map(({song, mr, lyrics, synced, syncLabel, issues, external, captions}, i) => {
                  const marked = followUps.has(song.id);
                  if (filtered && !issues.length && !marked) return null;
                  return <li key={song.id} value={i+1} draggable={canMove}
                    onDragStart={e => {
                      e.dataTransfer.effectAllowed = "move";
                      e.dataTransfer.setData("text/plain", song.title);
                      handleDragStart(i);
                    }}
                    onDragOver={e => handleDragOver(e,i)} onDrop={e => handleDrop(e,i)} onDragEnd={handleDragEnd}
                    data-dragging={draggedIndex === i} data-target={dragOverIndex === i && draggedIndex !== i}>
                    {isOwner && !filtered && <GripVertical className="setlist-grip" size={17}/>}
                    <span className="setlist-index">{String(i+1).padStart(2,"0")}</span>
                    <button className="setlist-song" onClick={() => navigate(`${base}/songs/${song.id}`)}>
                      <strong>{song.title}</strong><span>{song.artist}</span>
                      {marked && <span className="setlist-mark">리허설 · 다시 확인</span>}
                    </button>
                    <div className="setlist-tags">
                      <Badge ok={mr || external} label={mr ? "MR" : external ? "외부 반주" : "MR 없음"}/>
                      {isOwner && !mr && synced && <label className="text-xs"><input type="checkbox" checked={external} onChange={() => toggle(song)} /> 외부 반주 준비함</label>}
                      {!!captions?.blank.length && <Badge ok={false} label={`자막 공백 ${captions.blank.length}줄`}/>}
                      {!!captions?.partial.length && <span className="text-xs">일부 자막 없음 {captions.partial.length}줄</span>}
                      <Badge ok={lyrics} label={lyrics ? "가사" : "가사 없음"}/>
                      <Badge ok={synced} label={syncLabel}/>
                    </div>
                    {isOwner && <div className="setlist-actions">
                      <button className="setlist-rehearse" disabled={busy} title="이 곡부터 리허설 · OBS 송출 꺼짐"
                        autoFocus={state?.focusSongId === song.id}
                        aria-label={song.title + "부터 리허설"} onClick={() => rehearse(song.id)}>
                        <Headphones size={16}/><span>여기서 리허설</span>
                      </button>
                      <button aria-label={song.title + " 수정"} title="곡 수정" onClick={() => navigate(`${base}/songs/${song.id}/edit`, { state: { sourcePlaylist: playlistId, reviewOnly: filtered } })}><Pencil size={16}/></button>
                      {!filtered && <div>
                        <button disabled={!canMove || i===0} aria-label={song.title + " 위로 이동"} onClick={() => moveSong(i,i-1)}><ChevronUp size={17}/></button>
                        <button disabled={!canMove || i===total-1} aria-label={song.title + " 아래로 이동"} onClick={() => moveSong(i,i+1)}><ChevronDown size={17}/></button>
                      </div>}
                      <button disabled={busy} aria-label={song.title + " 플레이리스트에서 제거"} onClick={() => remove(song)}><X size={17}/></button>
                    </div>}
                  </li>;
                })}
              </ol>
            </>}
          </section>
        </div>
      )}
    </main>
  );
}

function Badge({ok, label}: {ok: boolean; label: string}) {
  return <span data-present={ok}>{ok ? <CircleCheck size={14}/> : <CircleMinus size={14}/>}{label}</span>;
}
