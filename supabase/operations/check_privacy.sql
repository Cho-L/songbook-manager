-- Read only. Does not call the maintenance function or return account data.
select
  exists (select 1 from pg_extension where extname = 'pg_cron') as cron_installed,
  to_regprocedure('songbook_maintenance.purge_expired_soop()') is not null as cleanup_function,
  exists (select 1 from pg_trigger where tgrelid = 'public.song_requests'::regclass
    and tgname = 'guard_soop_origin' and tgenabled in ('O','A')) as retention_guard,
  count(*) as expired_soop,
  to_regprocedure('public.songbook_directory(uuid)') is not null as directory_rpc,
  has_column_privilege('anon','public.profiles','email','SELECT') as anon_email_grant,
  has_column_privilege('authenticated','public.profiles','role','UPDATE') as member_role_update_grant
from public.song_requests
where source = 'soop' and requested_at <= statement_timestamp() - interval '720 hours';
