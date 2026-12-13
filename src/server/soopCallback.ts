// The opening owner tab checks both the popup WindowProxy and its exact origin.
export function soopCallback() {
  const nonce = crypto.randomUUID();
  return new Response(`<!doctype html><html lang="ko"><meta charset="utf-8">
    <title>SOOP 연결</title><p>신청곡 관리 화면으로 돌아가 연결 상태를 확인해 주세요.</p>
    <script nonce="${nonce}">
      const code = new URLSearchParams(location.search).get("code");
      history.replaceState(null, "", location.pathname);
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
