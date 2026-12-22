import { Link } from "react-router-dom";
import { ArrowLeft, ShieldCheck } from "lucide-react";

// Public build settings only. Do not commit personal contact details to the repository.
const owner = import.meta.env.VITE_SOOP_PRIVACY_OWNER?.trim();
const email = import.meta.env.VITE_SOOP_PRIVACY_EMAIL?.trim();
const sections = [
  ["채팅 연결과 신청 접수", [
    "방송인이 SOOP 로그인에 동의하면 인증 코드와 접근 토큰으로 본인 방송에 연결합니다. 방송인 ID와 연결 상태를 이용해 신청곡을 해당 노래책으로 보냅니다.",
    "관리 탭에서 SOOP Chat SDK가 채팅을 수신합니다. 접수 중에는 일반 채팅에서 ‘!신청 곡명’ 형식의 명령을 골라 시청자 ID, 닉네임, 신청 명령과 수신 시각을 송북매니저 서버로 보냅니다. 신청 명령에 연락처 등 개인정보를 적지 마세요.",
    "‘!투표 번호’는 시청자 ID, 투표 명령과 수신 시각을 서버로 보냅니다. 닉네임은 보내지 않습니다. 중복 방지용 회차별 해시값은 마감 처리 시 삭제하고, 집계 결과에는 투표자 정보가 포함되지 않습니다.",
  ]],
  ["저장하는 정보와 공개 범위", [
    "채팅 신청이 한 곡으로 확인되고 접수 조건을 충족하면 대기열에 바로 추가됩니다. 방송인은 닉네임과 신청곡을 확인하고 신청을 취소할 수 있습니다. 공개 웹 대기열에는 곡의 제목, 가수와 진행 상태가 표시됩니다. 신청자 닉네임과 채팅 내용은 공개 웹 대기열과 공개 조회 API에 제공하지 않습니다.",
    "신청 기록에는 닉네임, 곡명과 가수, 신청 출처와 시각, 대기 순서, 처리 상태가 포함됩니다. 중복 신청과 도배를 막기 위해 시청자 ID에서 만든 해시값을 저장합니다. ID 원문과 채팅 원문은 신청 기록에 저장하지 않습니다.",
  ]],
  ["보관 기간과 삭제", [
    "SOOP 신청 기록은 접수 시각부터 30일간 보관한 뒤 정기 삭제합니다. 승인 여부와 재생 상태에 관계없이 동일한 기준을 적용합니다. 대기열 순서를 바꿔도 보관 기간이 늘어나지 않습니다.",
    "방송인은 관리 화면에서 접수를 끄거나 연결을 해제할 수 있습니다. 연결은 최대 12시간 유지되며 토큰 만료나 연결 상태 미확인으로 더 일찍 종료될 수 있습니다. 연결 해제만으로 신청 기록이 삭제되지는 않습니다.",
  ]],
  ["외부 서비스와 정보 보호", [
    "SOOP은 로그인과 채팅 연동을 제공합니다. Cloudflare는 웹 요청과 방송 연결 상태를 처리하고 Supabase는 회원 인증과 신청 기록의 저장 및 조회를 처리합니다. 관리 기능은 노래책 소유자와 연결 식별자를 확인한 뒤 제공합니다.",
  ]],
  ["이용자의 권리와 문의", [
    "이용자 또는 법정대리인은 열람·정정·삭제·처리 정지나 동의 철회를 요청할 수 있습니다. 방송 채널, 신청 일시와 요청 사항을 알려주시면 필요한 범위에서 본인 또는 대리 권한을 확인한 뒤 회신합니다. 비밀번호와 인증 토큰은 보내지 마세요.",
    "회신 이메일 주소와 문의 내용은 답변과 후속 처리에 사용한 뒤 파기합니다. 법령상 보존 의무가 있는 정보는 해당 기간 동안 별도로 보관합니다. 개인정보 침해 상담은 118, 분쟁 조정은 1833-6972로 문의할 수 있습니다.",
  ]],
] as const;

export function SoopPrivacyPage() {
  return (
    <main className="karaoke-lobby min-h-screen px-4 py-9 sm:py-14">
      <article className="mx-auto max-w-3xl">
        <Link className="inline-flex items-center gap-2 text-sm font-semibold underline underline-offset-4" to="/">
          <ArrowLeft size={16} aria-hidden />송북매니저 홈
        </Link>
        <header className="my-7">
          <p className="flex items-center gap-2 font-semibold text-[#773b61]"><ShieldCheck aria-hidden size={19} />SOOP 채팅 신청곡</p>
          <h1 className="mt-2 text-3xl font-bold">개인정보 처리방침</h1>
          <p className="mt-3 text-sm">최초 시행 2026년 12월 13일 · 개정 2026년 12월 14일</p>
        </header>
        <div className="divide-y divide-[#ead8e3] rounded-3xl border border-[#ead8e3] bg-white px-5 sm:px-9">
          {sections.map(([heading, copy]) => (
            <section key={heading} className="py-6">
              <h2 className="text-lg font-bold">{heading}</h2>
              {copy.map((text) => <p className="mt-2 break-keep text-[15px] leading-7 text-[#513d4d]" key={text}>{text}</p>)}
            </section>
          ))}
          <footer className="py-6">
            {owner && email ? <>
              <p className="font-semibold">운영자 및 개인정보 보호책임자 · {owner}</p>
              <a className="mt-1 inline-block break-all underline" href={`mailto:${email}`}>{email}</a>
            </> : <p>개인정보 문의처 등록을 준비하고 있습니다.</p>}
            <p className="mt-3 text-sm">방침이 바뀌면 송북매니저 홈페이지에 변경 내용과 적용일을 안내합니다.</p>
          </footer>
        </div>
      </article>
    </main>
  );
}
