// 실제 Postgres(pglite, WASM)로 마이그레이션 SQL/RLS/RPC 를 검증한다.
// 실행: npm i --no-save @electric-sql/pglite && node tests/sql/song-requests-db.mjs  (package.json 에는 추가하지 않는다)
import { PGlite } from "@electric-sql/pglite";
import fs from "node:fs";
const R = new URL("../../supabase/", import.meta.url).pathname;
const db = new PGlite();
import assert from "node:assert/strict";
await db.exec(`
create schema auth;
create table auth.users (id uuid primary key, email text, raw_user_meta_data jsonb);
create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.uid', true), '')::uuid $$;
create role anon nologin; create role authenticated nologin; create role service_role nologin;
grant usage on schema public, auth to anon, authenticated, service_role;
alter default privileges in schema public grant all on tables to anon, authenticated, service_role;
alter default privileges in schema public grant execute on functions to anon, authenticated, service_role;
`);
await db.exec(fs.readFileSync(R + "schema.sql", "utf8"));
const sql = fs.readFileSync(R + "migrations/20261228_profile_privacy.sql", "utf8");
await db.exec(sql);
await db.exec(sql);
const ids = [1,2,3].map(i => "10000000-0000-4000-8000-00000000000"+i);
for (const id of ids) await db.query("insert into auth.users values ($1,$2,'{}')",[id,id+"@example.invalid"]);
await db.exec(`update public.profiles set role='super_admin' where id='${ids[2]}'`);
async function role(name, id = "") {
  await db.exec(`reset role; set role ${name}; select set_config('request.jwt.uid','${id}',false)`);
}
const rows = async sql => (await db.query(sql)).rows;
await role("anon");
const listing = await rows("select * from songbook_directory()");
assert.equal(listing.length,3);
assert.deepEqual(Object.keys(listing[0]),["id","name","created_at"]);
assert.equal(listing[0].name,"새 방송인");
assert.equal((await rows("select id from profiles")).length,0);
await assert.rejects(rows("select email from profiles"), {code:"42501"});
await role("authenticated",ids[0]);
assert.equal((await rows("select * from profiles")).length,1);
assert.equal((await rows(`select * from songbook_directory('${ids[1]}')`)).length,1);
await assert.rejects(rows("update profiles set role='super_admin'"), {code:"42501"});
await assert.rejects(rows("update profiles set email='fake@example.invalid'"), {code:"42501"});
assert.deepEqual(await rows("update profiles set name='방송인' returning id"),[{id:ids[0]}]);
await role("authenticated",ids[2]);
assert.equal((await rows("select * from profiles")).length,3);
await db.close();
console.log("PASS profile directory and owner permissions");
