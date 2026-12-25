import { Link } from "react-router-dom";

export function NotFoundPage() {
  return (
    <main className="mx-auto flex min-h-[80vh] max-w-md flex-col items-center justify-center px-6 text-center">
      <h1 className="text-2xl font-bold">페이지를 찾을 수 없어요</h1>
      <p className="mt-3 text-sm leading-relaxed opacity-75">
        주소가 바뀌었거나 잘못 입력됐어요. 방송인에게 받은 링크라면 주소 끝까지 복사됐는지 확인해 주세요.
      </p>
      <Link to="/" className="mt-6 inline-flex min-h-11 items-center rounded-full bg-amber-400 px-5 text-sm font-semibold text-[#14161F]">
        노래책 찾으러 가기
      </Link>
    </main>
  );
}
