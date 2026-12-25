-- 목록 표시 설정만 지운다. 실행하면 숨긴 노래책이 다시 첫 화면에 나온다. 앱은 이 열이 없어도 동작한다.
begin;
set local lock_timeout = '5s';
alter table public.book_designs drop column if exists is_listed;
commit;
notify pgrst, 'reload schema';
select 'book listing rolled back' as result;
