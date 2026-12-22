-- Owner-only queue operation. No new queue rows, tracking tables or public fields.
begin;
set local lock_timeout = '5s';
create or replace function public.queue_next_request(
  p_book uuid, p_expected uuid[], p_request uuid, p_poll uuid, p_choice integer, p_restore integer
) returns uuid language plpgsql security definer set search_path = '' as $$
declare
  v_poll public.live_polls;
  v_target uuid;
  v_ids uuid[];
  v_order uuid[];
  v_rest uuid[];
begin
  if auth.uid() is null or auth.uid() is distinct from p_book then raise exception 'owner only'; end if;
  perform 1 from public.profiles where id=p_book for update;
  if p_poll is not null then
    select * into v_poll from public.live_polls where book_id=p_book and id=p_poll for update;
    if not found or not v_poll.closed or p_request is not null or p_restore is not null
      or p_choice is null or p_choice not between 1 and cardinality(v_poll.candidates)
      or v_poll.counts[p_choice]<=0 or v_poll.counts[p_choice] < any(v_poll.counts)
      then raise exception 'invalid winner'; end if;
    v_target := v_poll.candidates[p_choice];
  else
    if p_choice is not null or p_request is null then raise exception 'invalid request'; end if;
    v_target := p_request;
  end if;

  -- Compare the locked order with what the owner saw. New arrivals at the tail are safe.
  select array_agg(q.id order by q.position,q.requested_at,q.id) into v_ids from (
    select id,position,requested_at from public.song_requests
    where book_id=p_book and status='approved' order by id for update
  ) q;
  if v_ids is null or p_expected is null or cardinality(p_expected)=0
    or v_ids[1:cardinality(p_expected)] is distinct from p_expected
    or array_position(p_expected,v_target) is null then raise exception 'queue changed'; end if;

  if p_restore is not null then
    if v_ids[1]<>v_target or p_restore not between 2 and cardinality(p_expected)
      then raise exception 'queue changed'; end if;
    v_rest := v_ids[2:cardinality(v_ids)];
    v_order := v_rest[1:p_restore-1] || array[v_target] || v_rest[p_restore:cardinality(v_rest)];
  else
    if not exists(select 1 from public.song_requests where id=v_target and book_id=p_book and song_id is not null)
      then raise exception 'song unavailable'; end if;
    if v_ids[1]=v_target then return v_target; end if;
    v_order := array_prepend(v_target,array_remove(v_ids,v_target));
  end if;
  update public.song_requests r set position=o.pos::int
    from unnest(v_order) with ordinality as o(id,pos)
    where r.id=o.id and r.book_id=p_book and r.status='approved' and r.position<>o.pos;
  return v_target;
end $$;
revoke all on function public.queue_next_request(uuid,uuid[],uuid,uuid,integer,integer) from public,anon,authenticated;
grant execute on function public.queue_next_request(uuid,uuid[],uuid,uuid,integer,integer) to authenticated;
commit;
select 'queue next applied' as result;
