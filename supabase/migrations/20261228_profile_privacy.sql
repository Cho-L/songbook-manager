-- Run as table owner after deploying the directory client. No profile data is rewritten.
begin;
set local lock_timeout = '5s';

create or replace function public.songbook_directory(p_book uuid default null)
returns table(id uuid, name text, created_at timestamptz)
language sql stable security definer set search_path = ''
as $$
  select p.id, p.name, p.created_at from public.profiles p
  where p.role in ('admin','super_admin') and (p_book is null or p.id = p_book)
  order by p.created_at, p.id
$$;
revoke all on function public.songbook_directory(uuid) from public;
grant execute on function public.songbook_directory(uuid) to anon, authenticated;

-- Avoid recursively evaluating profiles RLS. No caller-selected account.
create or replace function public.can_list_private_profiles()
returns boolean language sql stable security definer set search_path = ''
as $$
  select exists (select 1 from public.profiles where id = auth.uid() and role = 'super_admin')
$$;
revoke all on function public.can_list_private_profiles() from public, anon;
grant execute on function public.can_list_private_profiles() to authenticated;

alter table public.profiles enable row level security;
drop policy if exists profiles_public_read on public.profiles;
drop policy if exists profiles_private_read on public.profiles;
create policy profiles_private_read on public.profiles for select to authenticated
  using (id = (select auth.uid()) or (select public.can_list_private_profiles()));
-- A restrictive policy keeps the boundary if a legacy permissive read policy exists.
drop policy if exists profiles_read_guard on public.profiles;
create policy profiles_read_guard on public.profiles as restrictive for select to authenticated
  using (id = (select auth.uid()) or (select public.can_list_private_profiles()));
drop policy if exists profiles_anon_guard on public.profiles;
create policy profiles_anon_guard on public.profiles as restrictive for select to anon using (false);

revoke all on table public.profiles from public, anon, authenticated;
revoke update(id,email,name,role,created_at), insert(id,email,name,role,created_at)
  on public.profiles from public, anon, authenticated;
grant select, update(name) on public.profiles to authenticated;
-- Other policies check the caller's role with a subquery. Anonymous readers see zero rows.
grant select(id,role) on public.profiles to anon;
drop policy if exists profiles_name_guard on public.profiles;
create policy profiles_name_guard on public.profiles as restrictive for update to authenticated
  using (id = (select auth.uid())) with check (id = (select auth.uid()));

-- Never use the local part of an email as the public fallback name for new accounts.
create or replace function public.handle_new_user()
returns trigger language plpgsql security definer set search_path = ''
as $$
begin
  insert into public.profiles (id,email,name,role)
  values (new.id,new.email,coalesce(nullif(btrim(new.raw_user_meta_data ->> 'name'),''),'새 방송인'),'admin');
  return new;
end;
$$;
notify pgrst, 'reload schema';
commit;
select 'profile privacy applied' as result;
