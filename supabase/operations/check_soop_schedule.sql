-- Read only. Run as database administrator only if cron_installed is true.
with jobs as (
  select jobid, active, schedule, command from cron.job
  where jobname = 'songbook-purge-soop-30d' and database = current_database()
), last_run as (
  select r.status, r.end_time from cron.job_run_details r join jobs using (jobid)
  where r.end_time is not null order by r.end_time desc limit 1
)
select count(*) as jobs_found,
  count(*) filter (where active and schedule = '* * * * *'
    and command = 'select songbook_maintenance.purge_expired_soop();') as expected_active,
  (select status from last_run) as last_status,
  (select end_time from last_run) as last_finished,
  coalesce((select status = 'succeeded' and end_time >= statement_timestamp() - interval '5 minutes'
    from last_run), false) as recent_success
from jobs;
