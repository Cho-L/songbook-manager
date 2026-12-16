-- Apply after 20261207_chat_song_requests.sql. Existing open books start a fresh window.
alter table public.song_request_settings
  add column if not exists accepting_since timestamptz not null default now();

create or replace function public.track_request_window()
returns trigger language plpgsql set search_path = '' as $$
begin
  if tg_op = 'INSERT' or new.accepting is distinct from old.accepting then
    new.accepting_since := clock_timestamp();
  else
    new.accepting_since := old.accepting_since;
  end if;
  return new;
end;
$$;
revoke all on function public.track_request_window() from public, anon, authenticated;
drop trigger if exists track_request_window on public.song_request_settings;
create trigger track_request_window before insert or update on public.song_request_settings
  for each row execute function public.track_request_window();

create or replace function public.submit_verified_chat_song_request(
  p_book_id uuid, p_song_id uuid, p_name text, p_key text, p_source text,
  p_message_time bigint, p_song_updated_at timestamptz
) returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  opened timestamptz;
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
  return public.submit_chat_song_request(p_book_id, p_song_id, p_name, p_key, p_source);
end;
$$;
revoke all on function public.submit_verified_chat_song_request(uuid, uuid, text, text, text, bigint, timestamptz)
  from public, anon, authenticated;
grant execute on function public.submit_verified_chat_song_request(uuid, uuid, text, text, text, bigint, timestamptz)
  to service_role;
