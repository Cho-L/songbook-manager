import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";

const db = new PGlite();
const migration = readFileSync(new URL("../../supabase/migrations/20261219_stage_backdrops.sql", import.meta.url), "utf8");
await db.exec(`create table public.book_designs (backdrop text not null default 'none' check (backdrop in ('none','karaoke')));
  alter table public.book_designs enable row level security;
  insert into public.book_designs values ('none'),('karaoke');`);
await db.exec(migration);
await db.exec(migration);
assert.equal((await db.query("select relrowsecurity from pg_class where oid = 'public.book_designs'::regclass")).rows[0].relrowsecurity,true);
assert.deepEqual((await db.query("select backdrop from public.book_designs order by backdrop")).rows.map(r=>r.backdrop),["karaoke","none"]);
await db.exec("insert into public.book_designs values ('neon'),('sakura'),('orbit'),('lagoon'),('vinyl')");
await assert.rejects(db.exec("insert into public.book_designs values ('unknown')"), {code:"23514"});
await db.close();
console.log("PASS stage backdrops");
