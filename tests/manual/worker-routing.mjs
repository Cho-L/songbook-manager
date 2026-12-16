// After npm run build, start wrangler dev --local without credentials.
// Run node tests/manual/worker-routing.mjs [port] against that local Worker.
import assert from "node:assert/strict";
import test from "node:test";

const port = Number(process.argv[2] ?? 8787);
const origin = new URL(`http://127.0.0.1:${port}`);

for (const path of ["/api/youtube-search", "/api/song-requests", "/api/overlay-config", "/api/soop/config"]) {
  test(`${path} reaches the Worker before the SPA fallback`, async () => {
    // Omit q and book so the checks don't search YouTube or read any songbook.
    const response = await fetch(new URL(path, origin), { redirect: "error" });
    assert.match(response.headers.get("content-type") ?? "", /^application\/json\b/i);
    const data = await response.json();
    if (path === "/api/youtube-search") {
      assert.equal(response.status, 400);
      assert.equal(typeof data.error, "string");
    }
  });
}

test("home and songbook navigation still load the SPA", async () => {
  for (const path of ["/", "/books/demo"]) {
    const response = await fetch(new URL(path, origin), { redirect: "error" });
    assert.equal(response.status, 200);
    assert.match(await response.text(), /id="root"/);
  }
});
