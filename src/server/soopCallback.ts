// The opening owner tab checks both the popup WindowProxy and its exact origin.
export function soopCallback() {
  const nonce = crypto.randomUUID();
  return new Response(`<!doctype html><html lang="ko"><meta charset="utf-8">
    <title>SOOP 연결</title><p>신청곡 관리 화면으로 돌아가 연결 상태를 확인해 주세요.</p>
    <script nonce="${nonce}">
      const params = new URLSearchParams(location.search);
      const code = !params.has("error") && params.getAll("code").length === 1 ? params.get("code") : null;
      history.replaceState(null, "", "/");
      if (window.opener) {
        window.opener.postMessage({type: "soop-code", code}, location.origin);
        window.close();
      }
    </script></html>`, { headers: {
    "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store",
    "Referrer-Policy": "no-referrer",
    "Content-Security-Policy": `default-src 'none'; script-src 'nonce-${nonce}'; frame-ancestors 'none'; base-uri 'none'`,
  } });
}

interface SoopRoutes {
  SOOP_SITE_ORIGIN?: string;
  SOOP_BRIDGE?: {
    idFromName(name: string): unknown;
    get(id: unknown): { fetch(request: Request): Promise<Response> };
  };
}

/** The approved SOOP redirect is the root. Never send its code to the SPA or asset cache. */
export function handleSoopRoute(request: Request, env: SoopRoutes) {
  const url = new URL(request.url);
  const rootReturn = url.pathname === "/" && (url.searchParams.has("code") || url.searchParams.has("error"));
  if (!rootReturn && !url.pathname.startsWith("/api/soop/")) return;
  const bridge = env.SOOP_BRIDGE;
  if (!bridge || env.SOOP_SITE_ORIGIN !== url.origin) {
    return Response.json({ error: "unavailable" }, { status: 503, headers: { "Cache-Control": "no-store", "Referrer-Policy": "no-referrer" } });
  }
  if (rootReturn || url.pathname === "/api/soop/callback") {
    return request.method === "GET" ? soopCallback() : new Response(null, { status: 405 });
  }
  return bridge.get(bridge.idFromName("active-soop-broadcasts")).fetch(request);
}
