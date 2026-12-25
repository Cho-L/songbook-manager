import { supabase, isSupabaseConfigured, recoveryLink } from "./supabaseClient";
import { RESET_PATH } from "../utils/authRecovery";

export const authService = {
  isConfigured: isSupabaseConfigured,
  /** 이 페이지를 비밀번호 재설정 메일 링크로 열었는지 */
  recoveryLink,

  async signIn(email: string, password: string) {
    if (!supabase) throw new Error("Supabase가 설정되지 않았습니다.");
    const { data, error } = await supabase.auth.signInWithPassword({
      email,
      password,
    });
    if (error) throw error;
    return data.user;
  },

  async signUp(email: string, password: string, name: string) {
    if (!supabase) throw new Error("Supabase가 설정되지 않았습니다.");
    const { data, error } = await supabase.auth.signUp({
      email,
      password,
      options: { data: { name } },
    });
    if (error) throw error;
    // 이메일 확인(Confirm email)이 켜져 있으면 signUp 성공 직후에도
    // session이 null로 온다 — 이 경우 메일 확인 전까지는 로그인이 안 된다.
    const needsEmailConfirmation = !data.session;
    return { user: data.user, needsEmailConfirmation };
  },

  async requestPasswordReset(email: string) {
    if (!supabase) throw new Error("Supabase가 설정되지 않았습니다.");
    // 이 주소는 Supabase 대시보드의 Redirect URLs에도 등록돼 있어야 한다 (docs/password-reset.md).
    const { error } = await supabase.auth.resetPasswordForEmail(email, {
      redirectTo: `${window.location.origin}${RESET_PATH}`,
    });
    if (error) throw error;
  },

  async updatePassword(password: string) {
    if (!supabase) throw new Error("Supabase가 설정되지 않았습니다.");
    const { error } = await supabase.auth.updateUser({ password });
    if (error) throw error;
  },

  async signOut() {
    if (!supabase) return;
    const { error } = await supabase.auth.signOut();
    if (error) throw error;
  },

  async getCurrentUserId(): Promise<string | null> {
    if (!supabase) return null;
    const { data } = await supabase.auth.getSession();
    return data.session?.user.id ?? null;
  },

  onAuthStateChange(callback: (userId: string | null) => void) {
    if (!supabase) return () => {};
    const { data } = supabase.auth.onAuthStateChange((_event, session) => {
      callback(session?.user.id ?? null);
    });
    return () => data.subscription.unsubscribe();
  },
};
