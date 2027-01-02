-- Apply before the new client. Existing clients and RLS are unchanged.
begin;
create or replace function public.edit_request_queue(
  p_book uuid, p_action text, p_target uuid, p_playing uuid,
  p_expected uuid[], p_order uuid[]
) returns boolean language plpgsql security invoker set search_path = '' as $$
declare
  current_id uuid;
  ids uuid[];
  tail integer;
begin
  if auth.uid() is null or auth.uid() is distinct from p_book then return false; end if;
  -- Serialize with intake and legacy playback. Lock rows in queue_next_request order.
  perform pg_advisory_xact_lock(hashtextextended(p_book::text, 0));
  perform pg_advisory_xact_lock(hashtextextended(p_book::text, 1));
  perform id from public.song_requests where book_id=p_book
    and status in ('playing','approved','pending') order by id for update;
  select id into current_id from public.song_requests where book_id=p_book and status='playing';
  if current_id is distinct from p_playing then return false; end if;
  if p_action='start' then
    if not exists(select from public.song_requests where book_id=p_book and id=p_target
        and status='approved' and song_id is not null) then return false; end if;
    update public.song_requests set status='done' where book_id=p_book and id=current_id and status='playing';
    update public.song_requests set status='playing' where book_id=p_book and id=p_target and status='approved';
    if not found then raise exception 'queue changed'; end if;
  elsif p_action='skip' then
    select coalesce(max(position),0)+1 into tail from public.song_requests where book_id=p_book;
    update public.song_requests set position=tail,status='approved'
      where book_id=p_book and id=p_target and status in ('approved','playing');
    return found;
  elsif p_action='reorder' then
    select array_agg(id order by position,requested_at,id) into ids
      from public.song_requests where book_id=p_book and status='approved';
    if ids is null or ids is distinct from p_expected or p_order is null
      or cardinality(ids)<>cardinality(p_order) or not (ids <@ p_order) then return false; end if;
    update public.song_requests r set position=o.pos::int
      from unnest(p_order) with ordinality as o(id,pos)
      where r.book_id=p_book and r.id=o.id and r.status='approved' and r.position<>o.pos;
  else
    return false;
  end if;
  return true;
end $$;
revoke all on function public.edit_request_queue(uuid,text,uuid,uuid,uuid[],uuid[]) from public,anon,authenticated;
grant execute on function public.edit_request_queue(uuid,text,uuid,uuid,uuid[],uuid[]) to authenticated;
commit;
select 'queue edit applied' as result;
