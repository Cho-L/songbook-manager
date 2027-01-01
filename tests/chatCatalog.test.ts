import test from "node:test";
import assert from "node:assert/strict";
import { chatCatalog } from "../src/server/readBookSongs.ts";

const env = { SUPABASE_URL: "https://example.invalid", SUPABASE_SERVICE_ROLE_KEY: "fixture" };
test("catalog only shares successful reads within the book and intake generation for one second", async t => {
  t.mock.timers.enable({ apis: ["Date", "setTimeout"] });
  const load = chatCatalog();
  let reads = 0;
  const request = async () => { reads++; return Response.json([]); };
  await Promise.all(Array.from({ length: 30 }, () => load("a", "1", env, request)));
  assert.equal(reads, 1);
  t.mock.timers.tick(999);
  await load("a", "1", env, request);
  assert.equal(reads, 1);
  t.mock.timers.tick(1);
  await load("a", "1", env, request);
  await load("b", "1", env, request);
  await load("b", "2", env, request);
  assert.equal(reads, 4);
  await assert.rejects(load("a", "3", env, async () => Response.error()));
  await load("a", "3", env, request);
  assert.equal(reads, 5);
});
