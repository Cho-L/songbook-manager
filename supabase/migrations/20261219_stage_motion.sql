begin;
set local lock_timeout = '5s';
alter table public.book_designs add column if not exists stage_motion boolean not null default false;
commit;
select 'stage motion applied' as result;
