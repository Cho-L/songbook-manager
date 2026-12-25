export const RESET_PATH = "/admin/reset-password";

export type RecoveryLink = "none" | "ready" | "expired";

/**
 * 비밀번호 재설정 메일 링크는 결과를 URL 해시(#...&type=recovery 또는 #error_code=...)에 담아 돌아온다.
 * Supabase 클라이언트가 해시를 지우기 전에 읽어야 하므로 supabaseClient.ts에서 createClient보다 먼저 호출한다.
 * 토큰 값은 돌려주지도, 저장하지도 않는다.
 */
export function readRecoveryLink(hash: string, pathname: string): RecoveryLink {
  const params = new URLSearchParams(hash.replace(/^#/, ""));
  if (params.get("type") === "recovery" && params.has("access_token")) return "ready";
  // 가입 확인 메일의 오류와 섞이지 않도록, 오류는 재설정 화면으로 돌아왔을 때만 재설정 오류로 본다.
  if (pathname === RESET_PATH && (params.has("error") || params.has("error_code"))) return "expired";
  return "none";
}

const MESSAGES: Record<string, string> = {
  invalid_credentials: "이메일 또는 비밀번호가 맞지 않아요.",
  email_not_confirmed: "아직 이메일 확인이 끝나지 않았어요. 메일함에서 확인 링크를 눌러 주세요.",
  user_already_exists: "이미 가입된 이메일이에요. 로그인해 주세요.",
  email_exists: "이미 가입된 이메일이에요. 로그인해 주세요.",
  email_address_invalid: "사용할 수 없는 이메일 주소예요. 주소를 다시 확인해 주세요.",
  weak_password: "더 안전한 비밀번호가 필요해요. 길게 하거나 문자와 숫자를 섞어 주세요.",
  same_password: "지금 쓰는 비밀번호와 다른 비밀번호를 입력해 주세요.",
  over_email_send_rate_limit: "메일을 너무 자주 요청했어요. 잠시 뒤 다시 시도해 주세요.",
  over_request_rate_limit: "요청이 너무 많아요. 잠시 뒤 다시 시도해 주세요.",
  session_not_found: "재설정 시간이 지났어요. 메일을 다시 받아 주세요.",
  session_expired: "재설정 시간이 지났어요. 메일을 다시 받아 주세요.",
};

/** Supabase Auth 오류를 한국어 안내로 바꾼다. 모르는 오류는 원인을 숨기지 않고 원문을 보여준다. */
export function authErrorMessage(error: unknown): string {
  const code = error && typeof error === "object" && "code" in error ? String(error.code) : "";
  if (Object.hasOwn(MESSAGES, code)) return MESSAGES[code];
  if (error instanceof Error && error.name === "AuthSessionMissingError") return MESSAGES.session_expired;
  return error instanceof Error && error.message ? error.message : "요청에 실패했어요. 잠시 뒤 다시 시도해 주세요.";
}
