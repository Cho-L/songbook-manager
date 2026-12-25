import { useState } from "react";
import { Link } from "react-router-dom";
import { ChevronLeft } from "lucide-react";
import { useAuth } from "../hooks/useAuth";
import { authService } from "../services/authService";
import { authErrorMessage } from "../utils/authRecovery";

const inputCls =
  "w-full rounded-lg bg-white/[0.06] border border-white/10 px-3 py-2.5 text-[15px] text-white outline-none focus:border-amber-400/50 transition";
const submitCls =
  "mt-2 w-full rounded-xl bg-amber-400 text-[#14161F] font-medium py-3 text-[15px] disabled:opacity-50";

/** 메일 요청과 새 비밀번호 입력을 한 주소에서 처리한다. 메일 링크로 들어온 경우에만 새 비밀번호를 받는다. */
export function ResetPasswordPage() {
  const { profile, loading } = useAuth();
  const link = authService.recoveryLink;
  const [stage, setStage] = useState<"request" | "sent" | "change" | "done">(link === "ready" ? "change" : "request");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  async function run(action: () => Promise<void>, next: "sent" | "done") {
    setError(null);
    setSubmitting(true);
    try {
      await action();
      setStage(next);
    } catch (e) {
      setError(authErrorMessage(e));
    } finally {
      setSubmitting(false);
    }
  }

  function handleRequest(e: React.FormEvent) {
    e.preventDefault();
    void run(() => authService.requestPasswordReset(email), "sent");
  }

  function handleChange(e: React.FormEvent) {
    e.preventDefault();
    if (password !== confirm) {
      setError("두 비밀번호가 서로 달라요.");
      return;
    }
    void run(() => authService.updatePassword(password), "done");
  }

  const changing = stage === "change" || stage === "done";

  return (
    <main className="max-w-md mx-auto min-h-screen px-5 pt-8">
      <Link to="/admin/login" className="inline-flex p-2 -ml-2 text-white/60" aria-label="로그인으로 돌아가기">
        <ChevronLeft className="h-5 w-5" />
      </Link>
      <h1 className="text-2xl font-bold mt-4">{changing ? "새 비밀번호 설정" : "비밀번호 재설정"}</h1>

      {stage === "request" && (
        <>
          <p className="mt-2 text-sm leading-relaxed text-white/75">
            가입한 이메일을 입력하면 비밀번호를 다시 정할 수 있는 링크를 보내 드려요.
          </p>
          {link === "expired" && (
            <p role="alert" className="mt-4 text-[13px] text-amber-300">
              링크가 만료됐거나 이미 사용됐어요. 메일을 다시 받아 주세요.
            </p>
          )}
          <form onSubmit={handleRequest} className="mt-6 flex flex-col gap-4">
            <div>
              <label htmlFor="reset-email" className="text-xs text-white/75 mb-1.5 block">이메일</label>
              <input id="reset-email" type="email" autoComplete="email" className={inputCls} value={email}
                onChange={(e) => setEmail(e.target.value)} required />
            </div>
            {error && <p role="alert" className="text-[13px] text-red-400">{error}</p>}
            <button type="submit" disabled={submitting} className={submitCls}>
              {submitting ? "보내는 중..." : "재설정 메일 받기"}
            </button>
          </form>
        </>
      )}

      {stage === "sent" && (
        // 가입 여부가 드러나지 않도록 가입하지 않은 이메일에도 같은 안내를 보여준다.
        <div role="status" className="mt-4 text-sm leading-relaxed text-white/75">
          <p>가입된 이메일이라면 재설정 링크가 도착해요. 메일이 안 보이면 스팸함도 확인해 주세요.</p>
          <button type="button" onClick={() => setStage("request")} className="mt-4 min-h-11 text-amber-300 underline underline-offset-4">
            다른 이메일로 다시 받기
          </button>
        </div>
      )}

      {stage === "change" && (
        <form onSubmit={handleChange} className="mt-6 flex flex-col gap-4">
          <div>
            <label htmlFor="new-password" className="text-xs text-white/75 mb-1.5 block">새 비밀번호 (6자 이상)</label>
            <input id="new-password" type="password" autoComplete="new-password" className={inputCls} value={password}
              onChange={(e) => setPassword(e.target.value)} minLength={6} required />
          </div>
          <div>
            <label htmlFor="confirm-password" className="text-xs text-white/75 mb-1.5 block">새 비밀번호 확인</label>
            <input id="confirm-password" type="password" autoComplete="new-password" className={inputCls} value={confirm}
              onChange={(e) => setConfirm(e.target.value)} minLength={6} required />
          </div>
          {error && <p role="alert" className="text-[13px] text-red-400">{error}</p>}
          <button type="submit" disabled={submitting || loading} className={submitCls}>
            {submitting ? "바꾸는 중..." : "비밀번호 바꾸기"}
          </button>
          <button type="button" onClick={() => { setError(null); setStage("request"); }}
            className="min-h-11 text-[13px] text-white/60 hover:text-white/80">
            메일 다시 받기
          </button>
        </form>
      )}

      {stage === "done" && (
        <div role="status" className="mt-4 text-sm leading-relaxed text-white/75">
          <p>비밀번호를 바꿨어요. 다음부터 새 비밀번호로 로그인해 주세요.</p>
          <Link to={profile ? `/books/${profile.id}` : "/admin/login"} className={`${submitCls} mt-6 block text-center`}>
            {profile ? "내 노래책 열기" : "로그인하기"}
          </Link>
        </div>
      )}
    </main>
  );
}
