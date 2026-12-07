-- Only a trusted chat bridge uses this function. Reuse existing queue rules and
-- record the platform in the same transaction as creating the pending request.
create or replace function public.submit_chat_song_request(
  p_book_id uuid,
  p_song_id uuid,
  p_name text,
  p_key text,
  p_source text
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  result jsonb;
begin
  if p_source is null or p_source not in ('chzzk', 'soop') then
    return jsonb_build_object('ok', false, 'code', 'bad_request');
  end if;

  result := public.submit_song_request(p_book_id, p_song_id, p_name, p_key);
  if (result->>'ok')::boolean then
    update public.song_requests
      set source = p_source
      where book_id = p_book_id and id = (result->>'id')::uuid;
  end if;
  return result;
end;
$$;

revoke all on function public.submit_chat_song_request(uuid, uuid, text, text, text)
  from public, anon, authenticated;
grant execute on function public.submit_chat_song_request(uuid, uuid, text, text, text)
  to service_role;
