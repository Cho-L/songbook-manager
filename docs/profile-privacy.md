# 공개 전 개인정보 점검

이 변경은 운영 DB를 자동 변경하지 않습니다. 약관과 방침은 검토용 초안이며 다음 내용을 확인한 뒤 공개하세요.

- 담당자와 공개용 이메일을 Cloudflare의 **빌드 환경**에 VITE_SOOP_PRIVACY_OWNER, VITE_SOOP_PRIVACY_EMAIL로 지정합니다. 기존 SOOP용 문의처를 전체 서비스에도 쓸 수 있는지 확인합니다. 빌드 결과와 공개 페이지에 표시되므로 비밀값은 넣지 않습니다.
- 실제 시행일, 처리 근거와 서비스별 보유 기간, 수탁자와 국외 처리, 삭제·탈퇴 절차 및 담당자, 미성년자 이용 조건, YouTube 등 외부 약관을 검토해 확정합니다. 가입과 웹 신청 전에 안내가 보이는지 확인합니다. 동의 기록이나 자동 탈퇴는 구현하지 않았습니다.
- docs/soop-retention.md의 예약 실행 이력과 만료 수를 확인합니다. /privacy/soop에서 실제 문의처가 표시되고 메일을 받을 수 있는지 확인합니다.
- 메모는 기존 공개 정보입니다. 새 안내는 저장한 메모를 숨기지 않습니다. 노래책 목록 표시 설정은 검색과 목록에만 적용됩니다. 기존 활동명에 이메일 앞부분이 들어간 계정은 본인과 확인 후 정비합니다.

## DB 반영 순서

1. 현재 profiles 정책, 테이블·열별 권한, 트리거 및 다른 연동을 백업하고 소유자 승인을 받습니다. 권한이 기본 스키마와 다르면 먼저 차이를 검토합니다.
2. 새 웹 버전을 먼저 배포합니다. RPC가 아직 없을 때만 기존 목록 조회를 사용합니다. **SQL 실행 전까지 이전 권한이 유지됩니다.** 새 버전과 같은 시점에 적용할 수 있도록 미리 준비합니다.
3. 테이블 소유자로 supabase/migrations/20261228_profile_privacy.sql을 실행합니다. 'profile privacy applied'를 확인합니다. 새 프로젝트에서도 기본 schema.sql 이후 동일하게 적용합니다.
4. 익명 목록, 활동명 조회, 로그인, 본인 이름 변경, 최고 관리자 목록, 신청과 오버레이의 소유자 권한을 검증합니다. 기존 탭은 목록 갱신에 실패할 수 있어 새로고침이 필요합니다. 기존 곡과 메모, 이메일, 역할은 변경하지 않습니다.

## 복구

웹 변경만 되돌릴 때도 새 directory 호출은 유지합니다. 기존 클라이언트는 보호된 테이블에서 전체 목록을 불러오지 못합니다. DB 장애 시 공개 조회를 잠시 중단하고 백업한 정책을 별도 환경에서 검증한 뒤 복구합니다. 이전 공개 이메일 권한이나 역할 수정 권한을 그대로 재부여하지 마세요.

## 운영자용 읽기 전용 점검

1. SQL Editor에서 [권한·보관 현황](../supabase/operations/check_privacy.sql)을 실행합니다. 개인정보를 반환하지 않습니다. cleanup_function, retention_guard 및 cron_installed가 모두 true인지 확인합니다. expired_soop은 만료된 행 수입니다. 0이어도 예약 실행 여부는 별도 확인합니다.
2. cron_installed가 true일 때만 [예약 이력](../supabase/operations/check_soop_schedule.sql)을 실행합니다. jobs_found와 expected_active는 각각 1, recent_success는 true가 기대값입니다. 최근 완료 기록 5분은 점검용 기준입니다. 이력 기록이 꺼져 있으면 실제 실행 여부를 별도로 확인해야 합니다. 예약이 없거나 계속 실패하면 SOOP 신규 접수를 중지하고 [운영 절차](soop-retention.md)를 확인합니다. 예약 등록은 별도 승인 대상입니다.
3. 프로필 변경 이후 directory_rpc는 true, anon_email_grant와 member_role_update_grant는 false가 기대값입니다. 이 값은 열 권한만 확인합니다. 실제 공개 범위는 RLS와 함수 권한도 함께 검토합니다.
4. 웹 신청 화면에서 이전 공통 닉네임이 자동 입력되지 않는지 확인합니다. 신청만 한 후 새로고침, 직접 저장 후 다른 노래책 방문, 저장한 이름 삭제 후 재방문을 확인합니다. 이전 버전으로 되돌리면 사용자가 직접 지우지 않은 공통 닉네임이 다시 자동 입력될 수 있습니다.

### 문의처 표시 점검

1. Cloudflare Workers & Pages에서 `songbook-manager`의 빌드 설정을 엽니다. 운영 빌드에 공개할 담당자명과 문의용 주소를 각각 `VITE_SOOP_PRIVACY_OWNER`, `VITE_SOOP_PRIVACY_EMAIL`로 지정합니다. 런타임 변수만 바꾸면 기존 정적 파일에 반영되지 않습니다.
2. 승인된 빌드가 배포되면 로그아웃 상태에서 [개인정보 안내](https://songbook-manager.sbook.workers.dev/privacy), [SOOP 안내](https://songbook-manager.sbook.workers.dev/privacy/soop), [이용약관](https://songbook-manager.sbook.workers.dev/terms)을 엽니다.
3. 세 화면 모두 준비 중 문구가 없어지고 같은 담당자와 메일 링크가 표시되는지 확인합니다. 운영자가 직접 테스트 메일을 보내 받은편지함까지 확인합니다.
