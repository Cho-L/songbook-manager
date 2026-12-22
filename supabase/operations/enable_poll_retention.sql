-- Supabase Cron: expire only voting rounds past their deadline and erase
-- their short-lived duplicate/rate-limit identifiers. Keep aggregate totals.
do $$
declare
  job_name constant text := 'songbook-expire-live-polls';
  task constant text := $task$
    with expired as (
      update public.live_polls set closed=true
      where not closed and ends_at<=clock_timestamp() returning id
    ) delete from public.live_ballots where poll_id in (select id from expired);
  $task$;
begin
  if exists(select 1 from cron.job where jobname=job_name and
    (command<>task or database<>current_database() or username<>current_user)) then
    raise exception 'Conflicting live poll job';
  end if;
  perform cron.schedule(job_name,'* * * * *',task);
end $$;
select 'poll cleanup scheduled' as result;
