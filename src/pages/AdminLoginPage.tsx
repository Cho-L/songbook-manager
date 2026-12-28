import { InfoLinks } from "./ServiceInfoPage";
import { useEffect, useState } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { ChevronLeft } from "lucide-react";
import { useAuth } from "../hooks/useAuth";
import { authErrorMessage, RESET_PATH } from "../utils/authRecovery";

export function AdminLoginPage() {
  const navigate = useNavigate();
  const location = useLocation();
  const { login, signup, profile, authError } = useAuth();
  const [mode, setMode] = useState<"login" | "signup">(() => new URLSearchParams(location.search).get("mode")==="signup" ? "signup" : "login");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [name, setName] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [signupNotice, setSignupNotice] = useState<string | null>(null);

  useEffect(() => {
    if (profile) {
      // RequireOwner가 넘겨준 원래 경로가 "내 노래책" 안의 경로일 때만 그곳으로 돌아간다.
      // (그 외에는 기존처럼 내 노래책 홈 — 외부 주소로 보내는 일이 없도록 경로를 검사한다)
      const from = (location.state as { from?: string } | null)?.from;
      const ownBase = `/books/${profile.id}`;
      const safeFrom = from && (from === ownBase || from.startsWith(`${ownBase}/`)) ? from : ownBase;
      navigate(safeFrom, { replace: true });
    }
  }, [profile, navigate, location.state]);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setSignupNotice(null);
    setSubmitting(true);
    try {
      if (mode === "login") {
        await login(email, password);
      } else {
        const result = await signup(email, password, name);
        if (result.needsEmailConfirmation) {
          setSignupNotice(
            "가입 확인 메일을 보냈어요. 메일함에서 확인 링크를 눌러주셔야 로그인할 수 있어요."
          );
        } else {
          // 이메일 확인이 꺼져있으면 signUp 직후 바로 세션이 생겨
          // useAuth의 onAuthStateChange가 profile을 채우고 위 useEffect가 자동으로 이동시킨다.
        }
      }
    } catch (err) {
      setError(authErrorMessage(err));
    } finally {
      setSubmitting(false);
    }
  }

  const inputCls =
    "w-full rounded-lg bg-white/[0.06] border border-white/10 px-3 py-2.5 text-[15px] text-white placeholder-white/30 outline-none focus:border-amber-400/50 transition";

  return (
    <div className="max-w-md mx-auto min-h-screen px-5 pt-8">
      <button
        onClick={() => navigate("/")}
        className="p-2 -ml-2 text-white/60"
        aria-label="뒤로가기"
      >
        <ChevronLeft className="h-5 w-5" />
      </button>

      <h1 className="text-2xl font-bold mt-4">
        송북매니저 {mode === "login" ? "로그인" : "회원가입"}
      </h1>
      <p className="mt-2 text-sm leading-relaxed text-white/75">
        {mode === "signup" ? "방송에 쓸 노래책을 만들어요. 등록한 곡은 시청자가 검색하고 신청할 수 있어요." : "내 노래책과 방송 설정을 열어 보세요."}
      </p>

      <InfoLinks/>
      <form onSubmit={handleSubmit} className="mt-6 flex flex-col gap-4">
        {mode === "signup" && (
          <div>
            <label className="text-xs text-white/75 mb-1.5 block">방송 활동명 (공개되는 이름)</label>
            <input aria-label="방송 활동명" className={inputCls} value={name} onChange={(e) => setName(e.target.value)} required />
          </div>
        )}
        <div>
          <label className="text-xs text-white/75 mb-1.5 block">이메일</label>
          <input
            aria-label="이메일" type="email"
            className={inputCls}
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            required
          />
        </div>
        <div>
          <label className="text-xs text-white/75 mb-1.5 block">비밀번호</label>
          <input
            aria-label="비밀번호" type="password"
            className={inputCls}
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            minLength={6}
            required
          />
        </div>

        {signupNotice && (
          <p className="text-[13px] text-amber-300">{signupNotice}</p>
        )}
        {(error || authError) && (
          <p className="text-[13px] text-red-400">{error ?? authError}</p>
        )}

        <button
          type="submit"
          disabled={submitting}
          className="mt-2 w-full rounded-xl bg-amber-400 text-[#14161F] font-medium py-3 text-[15px] disabled:opacity-50"
        >
          {submitting ? "처리 중..." : mode === "login" ? "로그인" : "회원가입"}
        </button>
      </form>

      <button
        onClick={() => setMode(mode === "login" ? "signup" : "login")}
        className="mt-4 min-h-11 text-[13px] text-white/70 hover:text-white"
      >
        {mode === "login" ? "계정이 없으신가요? 회원가입" : "이미 계정이 있으신가요? 로그인"}
      </button>
      {mode === "login" && (
        <Link to={RESET_PATH} className="flex min-h-11 w-fit items-center text-[13px] text-white/70 hover:text-white">
          비밀번호를 잊으셨나요?
        </Link>
      )}
    </div>
  );
}
