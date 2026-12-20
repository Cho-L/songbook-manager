-- Only direct song completions. No request, chat, viewer, lyric or audio data.
begin;
create table if not exists public.direct_performances (
  owner_id uuid not null references public.profiles(id) on delete cascade,
  song_id uuid not null references public.songs(id) on delete cascade,
  played_ms bigint not null check (played_ms > 0),
  primary key (owner_id, song_id, played_ms)
);
create index if not exists direct_performances_recent on public.direct_performances (owner_id, played_ms desc);
alter table public.direct_performances enable row level security;
revoke all on public.direct_performances from public, anon, authenticated;
grant select, delete on public.direct_performances to authenticated;
drop policy if exists own_history_read on public.direct_performances;
create policy own_history_read on public.direct_performances for select to authenticated
  using (owner_id = (select auth.uid()));
drop policy if exists own_history_delete on public.direct_performances;
create policy own_history_delete on public.direct_performances for delete to authenticated
  using (owner_id = (select auth.uid()));

-- Serialize retries from multiple devices. The client cannot set a different account's id.
create or replace function public.record_direct_plays(p_owner uuid, p_rows jsonb)
returns integer language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := auth.uid();
  item record;
  clock_ms bigint := floor(extract(epoch from statement_timestamp()) * 1000);
  inserted integer := 0;
begin
  if uid is null or p_owner is distinct from uid then raise exception 'wrong owner'; end if;
  if jsonb_typeof(p_rows) is distinct from 'array' or jsonb_array_length(p_rows) > 1000 then
    raise exception 'invalid batch';
  end if;
  perform pg_advisory_xact_lock(hashtextextended('direct-plays:' || uid::text, 0));
  for item in select * from jsonb_to_recordset(p_rows) as t(song_id uuid, played_ms bigint) order by played_ms loop
    if item.played_ms is null or item.played_ms < clock_ms - 31::bigint*86400000 or item.played_ms > clock_ms + 60000
      or not exists (select 1 from public.songs s where s.id = item.song_id and s.owner_id = uid) then
      raise exception 'invalid direct completion';
    end if;
    if not exists (select 1 from public.direct_performances h where h.owner_id = uid and h.song_id = item.song_id
       and h.played_ms between item.played_ms - 59999 and item.played_ms + 59999) then
      insert into public.direct_performances(owner_id,song_id,played_ms) values (uid,item.song_id,item.played_ms);
      inserted := inserted + 1;
    end if;
  end loop;
  return inserted;
end;
$$;
revoke all on function public.record_direct_plays(uuid,jsonb) from public, anon, authenticated;
grant execute on function public.record_direct_plays(uuid,jsonb) to authenticated;
commit;
select 'direct performances applied' as result;
