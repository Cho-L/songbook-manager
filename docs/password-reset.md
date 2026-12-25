# 비밀번호 재설정

로그인 화면의 **비밀번호를 잊으셨나요?**에서 메일을 요청하고, 메일 링크로 `/admin/reset-password`에 돌아와 새 비밀번호를 정합니다.

## 배포 전에 소유자가 할 일

Supabase 대시보드 → **Authentication → URL Configuration**에서 확인합니다. 코드로는 바꿀 수 없습니다.

1. **Site URL**: `https://songbook-manager.sbook.workers.dev`
2. **Redirect URLs**에 추가: `https://songbook-manager.sbook.workers.dev/admin/reset-password`

등록하지 않으면 Supabase가 링크를 Site URL로 돌려보냅니다. 정상 링크는 첫 화면에서도 새 비밀번호 화면으로 이어지지만, 만료된 링크는 안내가 제대로 나오지 않을 수 있습니다. 첫 화면 주소의 `?error=`는 Worker가 SOOP 연결 응답으로 처리하기 때문입니다(`src/server/soopCallback.ts`).

## 동작

- `src/services/supabaseClient.ts`가 `createClient`보다 먼저 URL 해시를 읽습니다. Supabase가 해시를 지우므로 순서를 바꾸면 안 됩니다.
- 토큰 값은 따로 저장하거나 기록하지 않습니다. 링크 종류(`none`, `ready`, `expired`)만 남깁니다.
- 새 비밀번호 화면은 재설정 링크로 연 페이지에서만 나옵니다. 새로고침하면 메일을 다시 요청해야 합니다.
- 가입하지 않은 이메일에도 같은 안내를 보여줍니다.
- 현재 Supabase의 기본값인 implicit 방식을 전제로 합니다. PKCE로 바꾸면 결과가 `?code=`로 오므로 `src/utils/authRecovery.ts`도 바꿔야 합니다.

## 배포 후 직접 확인

본인 계정으로 메일 요청 → 링크 열기 → 비밀번호 변경 → 로그아웃 → 새 비밀번호로 로그인까지 확인합니다. 같은 링크를 한 번 더 열어 만료 안내도 확인합니다.

## 되돌리기

이 기능을 추가한 PR을 revert하고 다시 배포합니다. DB 변경은 없습니다. 이미 바꾼 비밀번호는 그대로 유지됩니다.
