drop function if exists public.submit_verified_chat_song_request(uuid, uuid, text, text, text, bigint, timestamptz);
drop trigger if exists track_request_window on public.song_request_settings;
drop function if exists public.track_request_window();
alter table public.song_request_settings drop column if exists accepting_since;
