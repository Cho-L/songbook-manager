-- DESTRUCTIVE once scheduled. Review the counts first. Requires Supabase Cron.
do $$
declare
  job_name constant text := 'songbook-purge-soop-30d';
  task constant text := 'select songbook_maintenance.purge_expired_soop();';
begin
  if to_regprocedure('songbook_maintenance.purge_expired_soop()') is null then
    raise exception 'Install the SOOP retention migration first';
  end if;
  if exists (select 1 from cron.job where jobname = job_name and
      (command <> task or database <> current_database() or username <> current_user)) then
    raise exception 'Conflicting SOOP retention job';
  end if;
  perform cron.schedule(job_name, '* * * * *', task);
end;
$$;
