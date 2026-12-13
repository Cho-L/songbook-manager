-- Install only. No deletion runs until the separately approved cron job starts.
begin;
create schema if not exists songbook_maintenance;
revoke all on schema songbook_maintenance from public, anon, authenticated, service_role;

create index if not exists song_requests_soop_expiry_idx
  on public.song_requests (requested_at, id) where source = 'soop';

-- The trusted chat RPC assigns source after initial insertion. Once marked SOOP,
-- queue edits must never reset the original retention clock or remove its scope.
create or replace function songbook_maintenance.guard_soop_origin()
returns trigger language plpgsql security invoker set search_path = '' as $$
begin
  if old.source = 'soop' and
    (new.requested_at is distinct from old.requested_at or new.source is distinct from old.source) then
    raise exception 'SOOP request origin is immutable' using errcode = '23514';
  end if;
  return new;
end;
$$;
revoke all on function songbook_maintenance.guard_soop_origin() from public, anon, authenticated, service_role;
drop trigger if exists guard_soop_origin on public.song_requests;
create trigger guard_soop_origin before update of requested_at, source on public.song_requests
  for each row execute function songbook_maintenance.guard_soop_origin();

create or replace function songbook_maintenance.purge_expired_soop()
returns integer language plpgsql security invoker set search_path = '' as $$
declare
  removed integer;
begin
  with expired as (
    select id from public.song_requests
    where source = 'soop' and requested_at <= statement_timestamp() - interval '720 hours'
    order by requested_at, id limit 1000 for update skip locked
  )
  delete from public.song_requests r using expired e
    where r.id = e.id and r.source = 'soop';
  get diagnostics removed = row_count;
  return removed;
end;
$$;
revoke all on function songbook_maintenance.purge_expired_soop() from public, anon, authenticated, service_role;
commit;
