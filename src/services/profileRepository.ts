import { LobbyReadError } from "../utils/lobbyRead";
import type { Profile, UserRole } from "../types/user";
import { supabase, isSupabaseConfigured } from "./supabaseClient";

interface ProfileRow {
  id: string;
  email: string;
  name: string;
  role: string;
  created_at: string;
}

function toRole(role: string): UserRole {
  if (role === "super_admin") return "super_admin";
  if (role === "admin") return "admin";
  return "user";
}

function rowToProfile(row: ProfileRow): Profile {
  return {
    id: row.id,
    email: row.email,
    name: row.name,
    role: toRole(row.role),
    createdAt: row.created_at,
  };
}

// 로컬(데모) 모드에서 사용할 가짜 관리자 한 명 — songRepository.ts의 DEMO_OWNER_ID와 짝을 이룬다.
const DEMO_PROFILE: Profile = {
  id: "demo-owner",
  email: "demo@local",
  name: "데모 노래책",
  role: "admin",
  createdAt: new Date().toISOString(),
};

// Older installations can use the existing public columns until the migration is applied.
async function directory(book?: string, signal?: AbortSignal) {
  const query = supabase!.rpc("songbook_directory", { p_book: book ?? null });
  const { data, error, status } = await (signal ? query.abortSignal(signal).retry(false) : query);
  if (error?.code === "PGRST202") return null;
  if (error) throw signal ? new LobbyReadError(status) : error;
  return data as Pick<ProfileRow, "id" | "name" | "created_at">[];
}

export const profileRepository = {
  /** 공개 노래책 선택 화면에 표시할 관리자(super_admin 포함) 목록 */
  async listAdmins(signal: AbortSignal): Promise<Pick<Profile, "id" | "name" | "createdAt">[]> {
    if (!isSupabaseConfigured || !supabase) {
      return [DEMO_PROFILE];
    }
    const entries = await directory(undefined, signal);
    if (entries) return entries.map(row => ({ id: row.id, name: row.name, createdAt: row.created_at }));
    const { data, error, status } = await supabase
      .from("profiles")
      .select("id,name,created_at")
      .in("role", ["admin", "super_admin"])
      .order("created_at", { ascending: true }).abortSignal(signal).retry(false);

    if (error) throw new LobbyReadError(status);
    return data.map(row => ({ id: row.id, name: row.name, createdAt: row.created_at }));
  },

  async getDisplayName(id: string): Promise<string | null> {
    if (!isSupabaseConfigured || !supabase) {
      return id === DEMO_PROFILE.id ? DEMO_PROFILE.name : null;
    }
    const entries = await directory(id);
    if (entries) return entries[0]?.name ?? null;
    const { data, error } = await supabase.from("profiles").select("name").eq("id", id).maybeSingle();
    if (error) throw error;
    return data?.name ?? null;
  },

  async getById(id: string): Promise<Profile | null> {
    if (!isSupabaseConfigured || !supabase) {
      return id === DEMO_PROFILE.id ? DEMO_PROFILE : null;
    }
    const { data, error } = await supabase
      .from("profiles")
      .select("*")
      .eq("id", id)
      .maybeSingle();

    if (error) throw error;
    return data ? rowToProfile(data as ProfileRow) : null;
  },

  /** Super Admin 페이지용: 전체 사용자 목록 (role 무관) */
  async listAll(): Promise<Profile[]> {
    if (!isSupabaseConfigured || !supabase) {
      return [DEMO_PROFILE];
    }
    const { data, error } = await supabase
      .from("profiles")
      .select("*")
      .order("created_at", { ascending: true });

    if (error) throw error;
    return (data as ProfileRow[]).map(rowToProfile);
  },
};
