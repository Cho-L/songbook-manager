-- Requires 20261213 chat guards and 20261214 request privacy. Existing rows are unchanged.
begin;
create or replace function public.submit_verified_chat_song_request(
  p_book_id uuid, p_song_id uuid, p_name text, p_key text, p_source text,
  p_message_time bigint, p_song_updated_at timestamptz
) returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  opened timestamptz;
  result jsonb;
begin
  -- Match submit_song_request's lock order. Hold both rows through the insert.
  perform pg_advisory_xact_lock(hashtextextended(p_book_id::text, 0));
  select accepting_since into opened from public.song_request_settings
    where book_id = p_book_id and accepting for share;
  if not found then
    return jsonb_build_object('ok', false, 'code', 'closed');
  end if;
  if p_message_time is null or p_message_time < extract(epoch from opened) * 1000
      or p_message_time > extract(epoch from clock_timestamp()) * 1000 + 5000 then
    return jsonb_build_object('ok', false, 'code', 'stale_message');
  end if;
  perform 1 from public.songs where owner_id = p_book_id and id = p_song_id
    and updated_at = p_song_updated_at for share;
  if not found then
    return jsonb_build_object('ok', false, 'code', 'song_changed');
  end if;
  result := public.submit_chat_song_request(p_book_id, p_song_id, p_name, p_key, p_source);
  if result->>'ok' = 'true' then
    -- The submit RPC assigns the tail position under the book lock. Promote
    -- only this new request before commit, never older pending or web rows.
    update public.song_requests set status = 'approved'
      where book_id = p_book_id and id = (result->>'id')::uuid
        and source = p_source and song_id = p_song_id and status = 'pending';
    if not found then
      raise exception 'Chat request state mismatch';
    end if;
    result := result || jsonb_build_object('status', 'approved');
  end if;
  return result;
end;
$$;
revoke all on function public.submit_verified_chat_song_request(uuid, uuid, text, text, text, bigint, timestamptz)
  from public, anon, authenticated;
grant execute on function public.submit_verified_chat_song_request(uuid, uuid, text, text, text, bigint, timestamptz)
  to service_role;
commit;
select '20261217_chat_direct_queue applied' as result;
