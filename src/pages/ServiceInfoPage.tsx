import { Link } from "react-router-dom";

export function PrivacyContact() {
  const owner = import.meta.env.VITE_SOOP_PRIVACY_OWNER?.trim();
  const email = import.meta.env.VITE_SOOP_PRIVACY_EMAIL?.trim();
  return <>
    {owner && <p>운영자 및 개인정보 보호책임자 · {owner}</p>}
    {email ? <a className="inline-block break-all underline" href={`mailto:${email}`}>{email}</a>
      : <p>개인정보 문의처 등록을 준비하고 있습니다.</p>}
  </>;
}

export function InfoLinks() {
  return <nav aria-label="서비스 정책" className="flex flex-wrap justify-center gap-x-5 text-sm underline underline-offset-4">
    <Link className="inline-flex min-h-11 items-center" to="/terms">이용약관</Link>
    <Link className="inline-flex min-h-11 items-center" to="/privacy">개인정보처리방침</Link>
  </nav>;
}

const privacy = [
  ["회원과 노래책", "Supabase로 이메일과 비밀번호를 인증하고 계정 ID, 이메일, 활동명, 권한, 가입일을 관리해요. 활동명과 노래책에 등록한 곡 정보, 가사, 메모는 방문자가 볼 수 있어요. 첫 화면에서 노래책을 숨겨도 링크로 접근할 수 있어요."],
  ["신청과 투표", "신청을 처리하고 중복을 막기 위해 닉네임, 곡, 시각, 상태, 신청 경로와 구분용 해시를 처리해요. 방송인과 방송 화면에는 닉네임이 보일 수 있어요. 공개 웹 대기열에는 신청자 닉네임을 표시하지 않아요. 웹 투표에는 브라우저 식별값과 접속 IP에서 만든 회차별 구분값을 사용해요."],
  ["채팅 연결", "방송인이 연결하면 치지직·SOOP의 인증 정보와 채널 ID를 사용해요. 신청·투표 명령을 처리할 때 해당 채널의 시청자 식별값과 명령을 사용해요. 연결 해제와 신청 기록 삭제는 별개예요. SOOP 신청 기록은 접수 후 30일이 지나면 정기 삭제 대상이 돼요."],
  ["외부 처리와 검색", "Cloudflare가 서비스 요청을 처리하고 Supabase가 인증과 데이터 저장을 담당해요. 반주 검색·재생에 YouTube API Services와 임베디드 플레이어를 사용해요. 검색어 또는 영상 정보가 Google에 전달될 수 있어요. 가사 검색은 제목과 가수 등 곡 정보를 LRCLIB 등 검색 제공자에게 보내요. 내 노래책에서 AI 번역을 실행하면 가사 원문을 Cloudflare Workers AI로 보내요."],
  ["기기에 저장한 닉네임", "신청만으로 닉네임을 기기에 저장하지 않아요. 직접 저장하면 같은 브라우저에서 해당 노래책을 열 때 자동으로 입력돼요. 신청 화면에서 저장한 닉네임과 예전에 여러 노래책이 공유하던 닉네임을 각각 지울 수 있어요. 기기에서 지워도 이미 보낸 신청 기록은 남아요."],
  ["보관과 삭제", "회원 정보와 등록한 곡, 설정 및 신청 기록은 계정 관리와 방송 운영을 위해 서버에 저장돼요. 곡 삭제는 회원 탈퇴가 아니에요. 가사 검색 결과와 자동 번역 등은 이 브라우저에도 남을 수 있어요. 공용 기기에서는 로그아웃 후 사이트 데이터를 삭제하세요. 이때 기기에만 보관된 기록은 복구할 수 없어요."],
  ["열람·정정·삭제와 탈퇴", "본인 또는 법정대리인은 아래 문의처로 열람·정정·삭제·처리 정지·동의 철회와 회원 탈퇴를 요청할 수 있어요. 계정 또는 방송 채널과 요청 내용을 적어 주세요. 본인 확인에 필요한 정보만 요청하며 비밀번호와 방송 키는 보내지 마세요. 개인정보 침해 상담은 국번 없이 118로 문의할 수 있어요."],
];
const terms = [
  ["서비스 이용", "송북매니저는 노래책 관리, 신청곡 접수, 공연과 자막 표시를 지원해요. 시청자는 로그인 없이 공개 노래책을 보고 신청할 수 있어요. 접수와 선곡은 방송인이 관리하며 신청한 곡의 공연을 보장하지 않아요."],
  ["회원과 시청자의 책임", "계정과 방송 키가 포함된 오버레이 주소는 다른 사람에게 공유하지 마세요. 사칭, 도배, 타인 정보 공개, 권한 없는 접근은 금지해요. 방송인은 신청자의 정보를 신청곡 처리 목적에 맞게 사용해 주세요."],
  ["음원과 가사", "이용할 권리가 있는 자료만 등록하고 방송하세요. 검색이나 번역 결과를 제공해도 음원·가사·영상의 복제, 번역, 송출 권한이 부여되지는 않아요. YouTube 기능 이용 시 아래 YouTube 서비스 약관도 적용돼요."],
  ["서비스 변경과 문의", "외부 플랫폼의 장애, 정책, 이용 한도에 따라 기능이 제한될 수 있어요. 중요한 이용 조건이 바뀌면 사이트에 안내해요. 권리 침해 신고는 대상 노래책 URL과 사유를 아래 문의처로 보내 주세요."],
];

export function ServiceInfoPage({type}: {type:"privacy"|"terms"}) {
  const isPrivacy = type === "privacy";
  return <main className="karaoke-lobby min-h-screen px-4 py-10">
    <article className="mx-auto max-w-3xl rounded-3xl bg-white p-6 text-[#352339] sm:p-10">
      <Link className="underline" to="/">송북매니저 홈</Link>
      <h1 className="my-5 text-3xl font-bold">{isPrivacy ? "개인정보처리방침" : "이용약관"}</h1>
      {(isPrivacy ? privacy : terms).map(([heading, body]) => <section className="border-t border-[#ead8e3] py-4" key={heading}>
        <h2 className="mb-2 text-lg font-bold">{heading}</h2><p className="break-keep leading-7">{body}</p>
      </section>)}
      <div className="flex flex-wrap gap-4 text-sm underline">
        <Link to="/privacy/soop">SOOP 채팅 개인정보 안내</Link>
        <a href="https://www.youtube.com/t/terms">YouTube 서비스 약관</a>
        <a href="https://policies.google.com/privacy?hl=ko">Google 개인정보처리방침</a>
      </div>
      <footer className="mt-6 border-t pt-4"><PrivacyContact/><InfoLinks/></footer>
    </article>
  </main>;
}
