begin;
alter table public.live_polls add column if not exists started_at timestamptz not null default clock_timestamp();

-- The Worker verifies the channel and sends only a scoped account digest.
create or replace function public.chat_poll_vote(p_book uuid, p_message_time bigint, p_choice int, p_key text)
returns text language plpgsql security definer set search_path='' as $$
declare
  opened timestamptz;
  round_id uuid;
  voter text;
begin
  select accepting_since into opened from public.song_request_settings
    where book_id=p_book and accepting for share;
  if opened is null or p_key is null or p_key !~ '^[0-9a-f]{64}$' then return 'closed'; end if;
  select id into round_id from public.live_polls
    where book_id=p_book and not closed and ends_at>clock_timestamp()
      and p_message_time between ceil(extract(epoch from greatest(started_at,opened,clock_timestamp()-interval '120 seconds'))*1000)
                             and floor(extract(epoch from clock_timestamp()+interval '5 seconds')*1000)
    for update;
  if not found then return 'closed'; end if;
  voter := encode(sha256(convert_to(round_id::text || ':' || p_key,'UTF8')),'hex');
  return public.live_poll(p_book,round_id,p_choice,voter,voter)->>'result';
end;
$$;
revoke all on function public.chat_poll_vote(uuid,bigint,int,text) from public,anon,authenticated;
grant execute on function public.chat_poll_vote(uuid,bigint,int,text) to service_role;
commit;
select 'chat polls applied' as result;
