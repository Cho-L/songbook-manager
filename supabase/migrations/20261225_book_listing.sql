-- 첫 화면 노래책 목록에 표시할지 정하는 설정. 기존 노래책은 모두 표시 상태로 유지된다.
-- 링크 접근과 RLS는 바꾸지 않는다. 쓰기는 기존 book_designs_owner_write 정책을 따른다.
begin;
set local lock_timeout = '5s';
alter table public.book_designs add column if not exists is_listed boolean not null default true;
commit;
notify pgrst, 'reload schema';
select 'book listing applied' as result;
