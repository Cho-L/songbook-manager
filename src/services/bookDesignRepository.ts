import { LobbyReadError } from "../utils/lobbyRead";
import { cleanBrand } from "../utils/bookBrand";
import { isStageBackdrop, DEFAULT_BOOK_DESIGN, type BookDesign } from "../types/bookDesign";
import { supabase, isSupabaseConfigured } from "./supabaseClient";

const LOCAL_KEY_PREFIX = "songbook:book-design:";

interface BookDesignRow {
  preset: string;
  accent_color: string;
  background_color: string;
  surface_color: string;
  text_color: string;
  backdrop?: string;
  brand?: unknown;
  stage_motion?: boolean;
  font?: string;
  title: string | null;
  description: string | null;
  song_display: string;
  is_listed?: boolean;
}

export type LobbyLook = Pick<BookDesign, "accentColor" | "title" | "description" | "isListed">;
type LobbyLookRow = Pick<BookDesignRow, "accent_color" | "title" | "description" | "is_listed"> & { owner_id: string };

function rowToDesign(row: BookDesignRow): BookDesign {
  return {
    preset: row.preset as BookDesign["preset"],
    accentColor: row.accent_color,
    backgroundColor: row.background_color,
    surfaceColor: row.surface_color,
    textColor: row.text_color,
    backdrop: row.backdrop === "karaoke" || isStageBackdrop(row.backdrop) ? row.backdrop : "none",
    brand: cleanBrand(row.brand),
    stageMotion: row.stage_motion === true,
    font: row.font === "clean" || row.font === "serif" ? row.font : "default",
    title: row.title,
    description: row.description,
    songDisplay: row.song_display as BookDesign["songDisplay"],
    isListed: row.is_listed !== false,
  };
}

function designToRow(design: Partial<BookDesign>) {
  const row: Record<string, unknown> = {};
  if (design.preset !== undefined) row.preset = design.preset;
  if (design.accentColor !== undefined) row.accent_color = design.accentColor;
  if (design.backgroundColor !== undefined) row.background_color = design.backgroundColor;
  if (design.surfaceColor !== undefined) row.surface_color = design.surfaceColor;
  if (design.textColor !== undefined) row.text_color = design.textColor;
  if (design.backdrop !== undefined) row.backdrop = design.backdrop;
  if (design.brand) row.brand = cleanBrand(design.brand);
  if (design.stageMotion !== undefined) row.stage_motion = design.stageMotion;
  if (design.font !== undefined) row.font = design.font;
  if (design.title !== undefined) row.title = design.title;
  if (design.description !== undefined) row.description = design.description;
  if (design.songDisplay !== undefined) row.song_display = design.songDisplay;
  if (design.isListed !== undefined) row.is_listed = design.isListed;
  return row;
}

export const bookDesignRepository = {
  async get(ownerId: string, includeBrand = false): Promise<BookDesign> {
    if (!isSupabaseConfigured || !supabase) {
      try {
        const raw = localStorage.getItem(LOCAL_KEY_PREFIX + ownerId);
        const local = raw ? JSON.parse(raw) : {};
        return { ...DEFAULT_BOOK_DESIGN, ...local, brand: cleanBrand(local.brand) };
      } catch {
        return DEFAULT_BOOK_DESIGN;
      }
    }
    const table = supabase.from("book_designs");
    const query = includeBrand ? table.select("*") : table.select(
      "preset,accent_color,background_color,surface_color,text_color,backdrop,stage_motion,font,title,description,song_display"
    );
    const { data, error } = await query.eq("owner_id", ownerId).maybeSingle();
    if (error) throw error;
    return data ? rowToDesign(data as BookDesignRow) : DEFAULT_BOOK_DESIGN;
  },

  /** 첫 화면에 필요한 디자인만 모든 노래책에서 한 번에 받는다. 저장한 적 없는 노래책은 결과에 없다. */
  async lobbyLooks(signal: AbortSignal): Promise<Map<string, LobbyLook>> {
    if (!isSupabaseConfigured || !supabase) {
      const ids = Object.keys(localStorage).filter((key) => key.startsWith(LOCAL_KEY_PREFIX)).map((key) => key.slice(LOCAL_KEY_PREFIX.length));
      return new Map(await Promise.all(ids.map(async (id) => [id, await bookDesignRepository.get(id)] as const)));
    }
    const base = "owner_id,accent_color,title,description";
    let result: { data: LobbyLookRow[] | null; error: { code?: string } | null; status: number } = await supabase.from("book_designs").select(`${base},is_listed`).abortSignal(signal).retry(false);
    // Only a missing legacy column permits a fallback. Never infer visibility on a failed read.
    if (result.error?.code === "42703") {
      result = await supabase.from("book_designs").select(base).abortSignal(signal).retry(false);
    }
    if (result.error) throw new LobbyReadError(result.status);
    const data = result.data;
    if (!Array.isArray(data)) throw new LobbyReadError(result.status);
    return new Map((data ?? []).map((row) => [row.owner_id, {
      accentColor: row.accent_color, title: row.title, description: row.description, isListed: row.is_listed !== false,
    }]));
  },

  async update(ownerId: string, patch: Partial<BookDesign>): Promise<BookDesign> {
    if (!isSupabaseConfigured || !supabase) {
      const current = await bookDesignRepository.get(ownerId, true);
      const merged = { ...current, ...patch };
      localStorage.setItem(LOCAL_KEY_PREFIX + ownerId, JSON.stringify(merged));
      return merged;
    }
    const { data, error } = await supabase
      .from("book_designs")
      .upsert({ owner_id: ownerId, ...designToRow(patch) }, { onConflict: "owner_id" })
      .select()
      .single();
    if (error?.code === "PGRST204" && patch.isListed !== undefined) {
      throw new Error("목록 표시 설정을 저장하려면 서버 업데이트가 필요해요. 이 설정을 되돌리면 나머지는 저장할 수 있어요.");
    }
    if (error?.code === "PGRST204" && patch.brand) {
      throw new Error("공개 프로필 저장을 위해 서버 업데이트가 필요해요.");
    }
    if (error?.code === "PGRST204" && patch.stageMotion !== undefined) {
      throw new Error("배경 효과 저장을 위해 서버 업데이트가 필요해요. 기존 디자인은 유지돼요.");
    }
    if (error?.code === "23514" && isStageBackdrop(patch.backdrop)) {
      throw new Error("새 테마를 저장하려면 서버의 배경 설정을 업데이트해야 해요. 기존 디자인은 그대로예요.");
    }
    if (error) throw error;
    return rowToDesign(data as BookDesignRow);
  },
};
