import { PGlite } from "@electric-sql/pglite";
import { readFile } from "node:fs/promises";
import assert from "node:assert/strict";

const db = new PGlite();
async function check(file) {
  const sql = await readFile(new URL("../../supabase/operations/" + file + ".sql", import.meta.url), "utf8");
  const { rows } = await db.query(sql);
  assert.equal(rows.length, 1);
  return rows[0];
}
try {
  await db.exec(`
    create role anon;
    create role authenticated;
    create table profiles(email text, role text);
    create table song_requests(source text, requested_at timestamptz);
    insert into song_requests values ('soop',now()-interval '721 hours'),('web',now()-interval '721 hours'),('soop',now());
  `);
  const first = await check("check_privacy");
  assert.equal(first.expired_soop, 1);
  assert.equal(first.cron_installed, false);
  assert.equal(first.cleanup_function, false);
  await db.exec(`
    create schema cron;
    create table cron.job(jobid int, jobname text, database text, active boolean, schedule text, command text);
    create table cron.job_run_details(jobid int, status text, end_time timestamptz);
  `);
  assert.equal((await check("check_soop_schedule")).jobs_found, 0);
  await db.exec(`
    insert into cron.job values(1,'songbook-purge-soop-30d',current_database(),true,'* * * * *','select songbook_maintenance.purge_expired_soop();');
    insert into cron.job_run_details values(1,'succeeded',now()-interval '10 minutes');
  `);
  assert.equal((await check("check_soop_schedule")).recent_success, false);
  await db.exec("insert into cron.job_run_details values(1,'succeeded',now()-interval '1 minute')");
  const ok = await check("check_soop_schedule");
  assert.equal(ok.expected_active, 1);
  assert.equal(ok.recent_success, true);
  await db.exec("update cron.job set active=false; insert into cron.job_run_details values(1,'failed',now())");
  const stopped = await check("check_soop_schedule");
  assert.equal(stopped.expected_active, 0);
  assert.equal(stopped.recent_success, false);
} finally {
  await db.close();
}
