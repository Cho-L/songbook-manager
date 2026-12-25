import { isUuid } from "../utils/songRequest";

/**
 * 메신저와 검색엔진이 /books/:id 링크를 읽을 때 노래책 이름이 담긴 미리보기를 돌려준다.
 *
 * - 사람이 여는 페이지에는 관여하지 않는다. 미리보기 로봇만 이름을 조회하므로 화면이 늦어지지 않는다.
 * - 조회에 실패하거나 늦으면 언제나 원래 페이지를 그대로 돌려준다.
 * - 활동명, 노래책 제목과 소개, 곡 수만 읽는다. 모두 노래책 화면에 이미 공개된 정보다.
 */
interface BookPreviewEnv {
  ASSETS: { fetch(request: Request): Promise<Response> };
  SUPABASE_URL?: string;
  SUPABASE_SERVICE_ROLE_KEY?: string;
}

const TIMEOUT_MS = 2000;
// kakaotalk-scrap만 찾는다. 카카오톡 안에서 사람이 여는 브라우저도 "KAKAOTALK"을 쓰기 때문이다.
const PREVIEW_AGENTS = /bot\b|bot\/|crawler|spider|kakaotalk-scrap|facebookexternalhit|facebookcatalog|meta-externalagent|whatsapp|skypeuripreview|iframely|embedly|yeti|daum/i;

export function previewTarget(request: Request): { id: string; requestPage: boolean } | null {
  if (request.method !== "GET" || !PREVIEW_AGENTS.test(request.headers.get("User-Agent") ?? "")) return null;
  const match = /^\/books\/([^/]+)(\/request)?(?:\/|$)/.exec(new URL(request.url).pathname);
  return match && isUuid(match[1]) ? { id: match[1], requestPage: Boolean(match[2]) } : null;
}

const clean = (value: unknown, max: number) => {
  const text = typeof value === "string" ? value.replace(/[\p{Cc}\p{Cf}\p{Zl}\p{Zp}\s]+/gu, " ").trim() : "";
  const chars = [...text];
  return chars.length > max ? chars.slice(0, max - 1).join("").trimEnd() + "…" : text;
};
const escapeHtml = (text: string) =>
  text.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

export function applyPreview(html: string, title: string, description: string, url: string): string {
  const [t, d, u] = [title, description, url].map(escapeHtml);
  const meta = (key: string, value: string) => (page: string) =>
    page.replace(new RegExp(`(<meta (?:name|property)="${key}" content=")[^"]*(")`), (_all, open: string, close: string) => open + value + close);
  return [
    (page: string) => page.replace(/<title>[^<]*<\/title>/, () => `<title>${t}</title>`),
    meta("description", d), meta("og:title", t), meta("og:description", d),
    (page: string) => page.replace("</head>", () => `<meta property="og:url" content="${u}" />\n  </head>`),
  ].reduce((page, change) => change(page), html);
}

async function readBook(id: string, env: BookPreviewEnv, fetchImpl: typeof fetch) {
  const key = env.SUPABASE_SERVICE_ROLE_KEY!;
  const signal = AbortSignal.timeout(TIMEOUT_MS);
  const read = (table: string, column: string, select: string, headers: Record<string, string> = {}) => {
    const url = new URL(`/rest/v1/${table}`, env.SUPABASE_URL);
    url.search = new URLSearchParams({ [column]: `eq.${id}`, select, limit: "1" }).toString();
    return fetchImpl(url.href, { headers: { apikey: key, Authorization: `Bearer ${key}`, ...headers }, signal });
  };
  const responses = await Promise.all([
    read("profiles", "id", "name"),
    read("book_designs", "owner_id", "title,description"),
    read("songs", "owner_id", "id", { Prefer: "count=exact" }),
  ]);
  if (responses.some((response) => !response.ok)) throw new Error("Book lookup failed");
  const [profiles, designs] = await Promise.all([responses[0].json(), responses[1].json(), responses[2].text()]);
  if (!Array.isArray(profiles) || !profiles.length) return null;
  const count = Number(responses[2].headers.get("Content-Range")?.split("/")[1]);
  return {
    title: clean(designs?.[0]?.title, 60) || `${clean(profiles[0].name, 40)}의 노래책`,
    description: clean(designs?.[0]?.description, 80),
    songs: Number.isSafeInteger(count) ? count : 0,
  };
}

export async function handleBookPage(request: Request, env: BookPreviewEnv, fetchImpl: typeof fetch = fetch): Promise<Response> {
  const target = previewTarget(request);
  if (!target || !env.SUPABASE_URL || !env.SUPABASE_SERVICE_ROLE_KEY) return env.ASSETS.fetch(request);
  try {
    // 조건부 요청 헤더를 넘기면 본문이 없는 304가 올 수 있어 주소만 넘긴다.
    const [page, book] = await Promise.all([env.ASSETS.fetch(new Request(request.url)), readBook(target.id, env, fetchImpl)]);
    if (!book || !page.ok || !page.headers.get("Content-Type")?.includes("text/html")) return env.ASSETS.fetch(request);
    const url = new URL(request.url);
    const invite = book.songs ? `${book.songs}곡 중에서 골라 로그인 없이 신청해 보세요.` : "로그인 없이 노래책을 볼 수 있어요.";
    const html = applyPreview(
      await page.text(),
      target.requestPage ? `${book.title} 신청곡 보내기` : book.title,
      book.description ? `${book.description} · ${invite}` : invite,
      `${url.origin}/books/${target.id}${target.requestPage ? "/request" : ""}`,
    );
    return new Response(html, { headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store" } });
  } catch (error) {
    // 주소나 응답 내용은 기록하지 않는다.
    console.error(JSON.stringify({ evt: "book_preview_failure", reason: error instanceof Error ? error.name : "unknown" }));
    return env.ASSETS.fetch(request);
  }
}
