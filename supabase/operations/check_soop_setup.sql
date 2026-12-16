-- Read only. Return booleans and aggregate counts, never viewer data or tokens.
select
  exists (select 1 from pg_policies where schemaname='public' and tablename='song_requests'
    and policyname='song_requests_book_only' and permissive='RESTRICTIVE') as owner_policy,
  to_regprocedure('public.submit_verified_chat_song_request(uuid,uuid,text,text,text,bigint,timestamptz)') is not null as chat_rpc,
  to_regprocedure('songbook_maintenance.purge_expired_soop()') is not null as retention_function,
  exists (select 1 from pg_extension where extname='pg_cron') as cron_installed,
  count(*) as soop_requests,
  count(*) filter (where requested_at <= statement_timestamp() - interval '720 hours') as expired_soop_requests
from public.song_requests where source='soop';
