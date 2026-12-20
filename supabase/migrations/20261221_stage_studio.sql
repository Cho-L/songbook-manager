-- Expand the existing backdrop check. No changes to saved designs or RLS.
begin;
set local lock_timeout = '5s';
alter table public.book_designs
  drop constraint if exists book_designs_backdrop_check,
  add constraint book_designs_backdrop_check check (backdrop in ('none','karaoke','neon','sakura','orbit','lagoon','vinyl','tokyo','livehouse','jazz','bloom','retro','noir'));
commit;
select 'stage studio applied' as result;
