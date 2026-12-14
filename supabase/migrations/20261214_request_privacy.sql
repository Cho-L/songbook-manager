-- Apply after request_queue_v2. No request records are modified.
begin;
alter table public.song_requests enable row level security;
drop policy if exists song_requests_book_only on public.song_requests;
-- Restrict even broad permissive grants (including super_admin).
create policy song_requests_book_only on public.song_requests
  as restrictive for all to authenticated
  using (book_id = auth.uid())
  with check (book_id = auth.uid());
revoke all on table public.song_requests from anon;

create or replace function public.get_public_request_queue(p_book_id uuid)
returns jsonb
language sql
security definer
set search_path = public
stable
as $$
  select jsonb_build_object(
    'accepting', coalesce((select accepting from public.song_request_settings where book_id = p_book_id), false),
    'pendingCount', (select count(*) from public.song_requests where book_id = p_book_id and status = 'pending'),
    'pendingSongIds', coalesce((
      select jsonb_agg(song_id) from public.song_requests
      where book_id = p_book_id and status = 'pending' and song_id is not null
    ), '[]'::jsonb),
    'queue', coalesce((
      select jsonb_agg(jsonb_build_object('songId', song_id, 'title', title, 'artist', artist, 'status', status)
                       order by (status = 'playing') desc, position, requested_at)
      from public.song_requests
      where book_id = p_book_id and status in ('approved', 'playing')
    ), '[]'::jsonb)
  );
$$;
revoke all on function public.get_public_request_queue(uuid) from public, anon, authenticated;
grant execute on function public.get_public_request_queue(uuid) to service_role;

commit;
select 'request privacy applied' as result;
