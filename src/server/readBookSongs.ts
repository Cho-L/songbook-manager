import type { Song } from "../types/song";
import { isUuid } from "../utils/songRequest";
import type { SongRequestEnv } from "./songRequestHandler";

export async function readBookSongs(bookId: string, env: SongRequestEnv, request: typeof fetch) {
  const key = env.SUPABASE_SERVICE_ROLE_KEY!;
  const url = new URL("/rest/v1/songs", env.SUPABASE_URL);
  url.searchParams.set("owner_id", "eq." + bookId);
  url.searchParams.set("select", "id,owner_id,updated_at,title,artist,title_aliases,artist_aliases");
  url.searchParams.set("order", "id.asc");
  url.searchParams.set("limit", "500");
  const songs: Song[] = [];
  while (true) {
    url.searchParams.set("offset", String(songs.length));
    const response = await request(url.href, {
      headers: { apikey: key, Authorization: "Bearer " + key },
      signal: AbortSignal.timeout(8000),
    });
    if (response.status === 400 && url.searchParams.get("select")?.includes("title_aliases")) {
      const failure = await response.json().catch(() => null);
      if (failure?.code === "42703" && /title_aliases|artist_aliases/.test(failure.message)) {
        url.searchParams.set("select", "id,owner_id,updated_at,title,artist");
        continue;
      }
    }
    if (!response.ok) throw new Error("Song lookup failed");
    const page = await response.json();
    if (!Array.isArray(page)) throw new Error("Invalid songs");
    if (!page.length) return songs;
    for (const row of page) {
      if (row.owner_id !== bookId || !isUuid(row.id)) throw new Error("Invalid book");
      songs.push({
        id: row.id, ownerId: bookId, title: row.title, artist: row.artist,
        titleAliases: row.title_aliases ?? [], artistAliases: row.artist_aliases ?? [],
        tags: [], favorite: false, createdAt: "", updatedAt: row.updated_at,
      });
    }
  }
}

// One loader per chat connection. Writes and vote checks always go to the DB.
export function chatCatalog() {
  let snapshot: { book: string; version: string; until: number; songs: Promise<Song[]> } | undefined;
  return (book: string, version: string, env: SongRequestEnv, request: typeof fetch) => {
    if (snapshot && snapshot.book === book && snapshot.version === version && Date.now() < snapshot.until) {
      return snapshot.songs;
    }
    const songs = readBookSongs(book, env, request);
    snapshot = { book, version, until: Infinity, songs };
    songs.then(() => {
      if (snapshot?.songs !== songs) return;
      snapshot.until = Date.now() + 1000;
      setTimeout(() => { if (snapshot?.songs === songs) snapshot = undefined; }, 1000);
    }, () => { if (snapshot?.songs === songs) snapshot = undefined; });
    return songs;
  };
}
