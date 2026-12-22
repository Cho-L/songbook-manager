begin;
set local lock_timeout = '5s';
create table if not exists public.live_polls (
  book_id uuid primary key references public.profiles(id) on delete cascade,
  id uuid unique not null default gen_random_uuid(),
  candidates uuid[] not null,
  counts integer[] not null,
  ends_at timestamptz not null,
  closed boolean not null default false
);
create table if not exists public.live_ballots (
  poll_id uuid references public.live_polls(id) on delete cascade,
  voter text not null, network text not null,
  created_at timestamptz not null default clock_timestamp(),
  primary key(poll_id,voter)
);
create index if not exists live_ballot_rate on public.live_ballots(poll_id,network,created_at);
alter table public.live_polls enable row level security;
alter table public.live_ballots enable row level security;
revoke all on public.live_polls,public.live_ballots from public,anon,authenticated;

create or replace function public.manage_live_poll(p_book uuid, p_action text, p_id uuid, p_candidates uuid[], p_seconds int)
returns void language plpgsql security definer set search_path = '' as $$
declare current_poll public.live_polls;
begin
  if auth.uid() is null or auth.uid() is distinct from p_book then raise exception 'owner only'; end if;
  perform 1 from public.profiles where id=p_book for update;
  select * into current_poll from public.live_polls where book_id=p_book for update;
  if current_poll.id is distinct from p_id then raise exception 'stale poll'; end if;
  if p_action='start' then
    if current_poll.closed=false and current_poll.ends_at>clock_timestamp() then raise exception 'already open'; end if;
    if p_seconds is null or p_seconds not in (30,60,120,300) or p_candidates is null
      or array_ndims(p_candidates) is distinct from 1 or array_lower(p_candidates,1)<>1
      or cardinality(p_candidates) not between 2 and 5 or
      (select count(distinct song_id) from public.song_requests where book_id=p_book and status='approved'
        and id=any(p_candidates)) <> cardinality(p_candidates) then raise exception 'invalid options'; end if;
    delete from public.live_polls where book_id=p_book;
    insert into public.live_polls(book_id,candidates,counts,ends_at)
    values(p_book,p_candidates,array_fill(0,array[cardinality(p_candidates)]),clock_timestamp()+make_interval(secs=>p_seconds));
  elsif p_action='close' and p_id is not null then
    update public.live_polls set closed=true where id=p_id;
    delete from public.live_ballots where poll_id=p_id;
  elsif p_action='clear' and p_id is not null then
    delete from public.live_polls where id=p_id;
  else raise exception 'invalid action'; end if;
end $$;

-- Only the Worker calls this RPC. No request IDs or personal details leave it.
create or replace function public.live_poll(p_book uuid, p_id uuid, p_choice int, p_voter text, p_network text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  poll public.live_polls;
  options jsonb;
  result text := 'view';
  valid boolean;
begin
  select * into poll from public.live_polls where book_id=p_book for update;
  if not found then return jsonb_build_object('poll',null,'result','missing'); end if;
  select count(*)=cardinality(poll.candidates) into valid from public.song_requests
    where book_id=p_book and id=any(poll.candidates) and status='approved';
  if not poll.closed and (not valid or poll.ends_at<=clock_timestamp()) then
    update public.live_polls set closed=true where id=poll.id;
    delete from public.live_ballots where poll_id=poll.id;
    poll.closed := true;
  end if;
  if p_id is not null then
    if p_id<>poll.id or poll.closed then result:='closed';
    elsif p_choice is null or p_choice not between 1 and cardinality(poll.candidates)
      or p_voter is null or p_network is null or p_voter !~ '^[0-9a-f]{64}$' or p_network !~ '^[0-9a-f]{64}$'
      then result:='invalid';
    elsif exists(select 1 from public.live_ballots where poll_id=p_id and voter=p_voter) then result:='duplicate';
    elsif (select count(*) from public.live_ballots where poll_id=p_id and network=p_network
      and created_at>clock_timestamp()-interval '10 seconds')>=20 then result:='limited';
    elsif poll.ends_at<=clock_timestamp() then result:='closed';
    else
      insert into public.live_ballots(poll_id,voter,network) values(p_id,p_voter,p_network);
      update public.live_polls set counts[p_choice]=counts[p_choice]+1 where id=p_id returning * into poll;
      result:='accepted';
    end if;
  end if;
  select jsonb_agg(jsonb_build_object('title',coalesce(r.title,'대기 종료'),'artist',coalesce(r.artist,''),
    'votes',poll.counts[i]) order by i) into options
    from generate_subscripts(poll.candidates,1) i left join public.song_requests r
    on r.id=poll.candidates[i] and r.book_id=p_book and r.status in ('approved','playing','done');
  return jsonb_build_object('result',result,'poll',jsonb_build_object('id',poll.id,'closed',poll.closed,
    'seconds',greatest(0,ceil(extract(epoch from poll.ends_at-clock_timestamp()))::int),'options',options));
end $$;
revoke all on function public.manage_live_poll(uuid,text,uuid,uuid[],int) from public,anon,authenticated;
grant execute on function public.manage_live_poll(uuid,text,uuid,uuid[],int) to authenticated;
revoke all on function public.live_poll(uuid,uuid,int,text,text) from public,anon,authenticated;
grant execute on function public.live_poll(uuid,uuid,int,text,text) to service_role;
commit;
select 'live polls applied' as result;
