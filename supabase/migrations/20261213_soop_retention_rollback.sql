-- Run as the scheduling role. Stops future purges, cannot restore deleted records.
begin;
do $$
declare
  target bigint;
begin
  if to_regclass('cron.job') is not null then
    select jobid into target from cron.job
      where jobname = 'songbook-purge-soop-30d' and database = current_database()
        and username = current_user and command = 'select songbook_maintenance.purge_expired_soop();';
    if found then perform cron.unschedule(target); end if;
  end if;
end;
$$;
drop trigger if exists guard_soop_origin on public.song_requests;
drop function if exists songbook_maintenance.guard_soop_origin();
drop function if exists songbook_maintenance.purge_expired_soop();
drop index if exists public.song_requests_soop_expiry_idx;
commit;
