begin;
set local lock_timeout = '5s';
alter table public.book_designs add column if not exists brand jsonb not null default '{}'
  check (jsonb_typeof(brand) = 'object' and octet_length(brand::text) <= 200000);
commit;
select 'book brand applied' as result;
