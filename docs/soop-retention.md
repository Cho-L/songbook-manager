# SOOP 신청 기록 30일 보관과 운영 전 확인 사항

## 삭제 범위

신청 시각(requested_at)으로부터 720시간이 지난 source = 'soop' 행이 대상입니다. 신청한 노래책과 상태에 관계없이 닉네임과 해시값을 포함한 신청 행 전체를 지웁니다. 대기·승인·재생 중인 신청도 대상이므로 관리자 및 공개 대기열과 OBS에서 사라질 수 있습니다. 원본 곡, 다른 출처의 신청, 노래책 설정은 유지합니다. SOOP으로 기록된 후에는 상태와 순서를 바꿔도 기한이 바뀌지 않도록 출처와 신청 시각 수정을 차단합니다.

매분 가장 오래된 1,000건까지 삭제합니다. 처리 중인 행을 건너뛰고 다음 실행에서 다시 확인합니다. 따라서 만료 후 다음 실행까지 시차가 있으며 장시간 잠금, 적체, 예약 작업 중단 시 지연될 수 있습니다. 백업이나 별도 로그에는 이 삭제 작업이 적용되지 않습니다.

## 승인 전 사전 점검

1. 운영자가 삭제 범위와 기존 만료 건수를 확인하고 운영 DB 변경과 예약 실행을 각각 승인해야 합니다. 아래 조회만으로는 삭제되지 않습니다.

```sql
select status, count(*) as expired, min(requested_at) as oldest
from public.song_requests
where source = 'soop' and requested_at <= statement_timestamp() - interval '720 hours'
group by status;
```

2. 로그인 없이 열리는 /privacy/soop에 공개할 책임자와 이메일을 빌드 설정 VITE_SOOP_PRIVACY_OWNER, VITE_SOOP_PRIVACY_EMAIL에 넣습니다. 두 값은 공개되므로 비밀 키를 넣지 않습니다. 누락되면 문의처 준비 문구가 표시됩니다. 연동을 켜기 전 실제 연락처, 방침 시행일, 처리 근거와 공개 범위를 확인합니다.
3. [Supabase 리전](https://supabase.com/docs/guides/platform/regions), [DB 백업](https://supabase.com/docs/guides/platform/backups), [Cloudflare Workers Logs](https://developers.cloudflare.com/workers/observability/logs/workers-logs/)에서 실제 프로젝트의 리전·요금제·PITR·로그 내보내기와 계약상 수탁자·국외 처리 조건을 확인합니다. 서비스별 공개 문서만으로는 이 계정의 처리 국가나 보존 기간이 확정되지 않습니다. 국외 이전이 있다면 이전 대상, 국가, 시기와 방법, 목적, 항목, 보유 기간, 거부 방법 및 영향 등 적용되는 고지를 보완합니다. 로그에 OAuth 쿼리, 토큰, 원문 채팅을 남기지 않습니다.

## 승인 후 실행 순서

1. 기존 신청곡 테이블과 공개 대기열 보호 정책을 확인합니다. 격리 환경에서 먼저 20261207_chat_song_requests.sql, 20261213_chat_intake_guards.sql 순으로 검증하고 승인한 운영 DB에 적용합니다.
2. DB 관리자 권한으로 supabase/migrations/20261213_soop_retention.sql을 적용합니다. 함수와 트리거, 인덱스만 생성합니다. 인덱스 생성 중에는 쓰기가 대기할 수 있습니다. 이 단계에서는 예약 실행이 시작되지 않습니다.
3. [Supabase Cron](https://supabase.com/docs/guides/cron)이 활성화됐는지 확인합니다. 동일 DB 관리자 역할로 supabase/operations/enable_soop_retention.sql을 적용하면 다음 분부터 과거 기록까지 영구 삭제됩니다. 새로고침이나 관리자 접속이 필요 없습니다. 같은 역할로 재실행해도 같은 이름의 작업 한 개만 유지됩니다.
4. 작업이 살아 있고 최근 실행이 성공했는지 아래 쿼리와 만료 건수로 확인합니다. 실패, 3분 이상 실행 기록 누락, 적체 지속 시 관리자에게 알리도록 모니터링합니다. 복원한 백업은 서비스 재개 전 만료 건수를 확인하고 다시 정리합니다.

```sql
select j.jobname, j.active, r.start_time, r.end_time, r.status, r.return_message
from cron.job j left join cron.job_run_details r using (jobid)
where j.jobname = 'songbook-purge-soop-30d'
order by r.start_time desc limit 5;
```

## 중단 및 복구

예약을 등록한 역할로 supabase/migrations/20261213_soop_retention_rollback.sql을 적용합니다. 해당 예약과 보호 트리거, 전용 함수와 인덱스만 제거하며 다른 작업과 Cron 확장, 기존 신청은 유지합니다. 진행 중인 작업이 완료될 수 있으므로 종료 여부도 확인합니다. 이미 삭제한 행은 롤백으로 복원되지 않습니다. 앱은 이전 빌드로 복구하고, 보관 기준을 지킬 수 없는 동안 SOOP 신규 접수를 중지합니다.
