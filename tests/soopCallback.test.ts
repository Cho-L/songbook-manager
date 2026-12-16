import test from "node:test";
import assert from "node:assert/strict";
import { handleSoopRoute } from "../src/server/soopCallback";

const origin = "https://example.test";
const env = {
  SOOP_SITE_ORIGIN: origin,
  SOOP_BRIDGE: {
    idFromName: (name: string) => name,
    get: () => ({ fetch: async () => new Response("bridge") }),
  },
};
const request = (path: string) => new Request(origin + path);

test("home, songbook links and other API routes stay with their normal handlers", () => {
  for (const path of ["/", "/?book=demo", "/books/123?code=abc", "/api/song-requests", "/api/youtube-search"]) {
    assert.equal(handleSoopRoute(request(path), env), undefined);
  }
});

test("root OAuth response has a fresh nonce, no assets and never echoes the code", async () => {
  const first = await handleSoopRoute(request("/?code=private_fixture"), env);
  const second = await handleSoopRoute(request("/?error=access_denied"), env);
  assert.equal(first?.status, 200);
  assert.equal(second?.status, 200);
  assert.equal(first?.headers.get("Cache-Control"), "no-store");
  assert.equal(first?.headers.get("Referrer-Policy"), "no-referrer");
  assert.notEqual(first?.headers.get("Content-Security-Policy"), second?.headers.get("Content-Security-Policy"));
  const html = await first!.text();
  assert.doesNotMatch(html, /private_fixture|src=|\/assets\//u);
  assert.match(html, /history.replaceState/u);
  assert.match(html, /postMessage\(.*location.origin\)/u);
});

test("only configured origin can reach the SOOP bridge or handle authorization", async () => {
  for (const path of ["/?code=fixture", "/api/soop/config"]) {
    assert.equal((await handleSoopRoute(request(path), {}))?.status, 503);
    assert.equal((await handleSoopRoute(new Request("https://other.test" + path), env))?.status, 503);
  }
  assert.equal(await (await handleSoopRoute(request("/api/soop/config"), env))?.text(), "bridge");
});
