# 작업 인수인계

ChatGPT, Claude 등 어떤 도구로 이어서 작업하더라도 먼저 읽는 문서입니다. 작업 규칙은 [AGENTS.md](../AGENTS.md)를 따릅니다. 작업을 마칠 때 이 문서도 같은 PR에서 고쳐 주세요.

마지막 갱신: 2026-12-25

## 지금 상태

- 기준: `main`의 #103 (첫 화면, 공유 미리보기, README 개편)
- 검토 대기: `fix/onboarding-gaps` 브랜치. 병합 여부는 GitHub PR에서 확인하세요.
  - 비밀번호 재설정과 한국어 로그인 오류. 배포 전 설정은 [password-reset.md](password-reset.md)
  - 휴대폰 샘플 방송에서 자막이 곡 제목을 덮던 문제
  - 샘플 방송 마지막 버튼을 회원가입으로 연결
  - 없는 주소의 안내 화면
- 검토 대기: `feature/book-listing` 브랜치. 위 브랜치에서 이어 만들었으므로 #104를 먼저 병합합니다.
  - 첫 화면 공개 설정. DB 변경과 적용 순서는 [book-listing.md](book-listing.md)

## 다음 작업 후보

위에서부터 진행을 권합니다. PR 하나에 한 가지씩 담으세요.

1. **첫 화면에 접수 상태 표시** — 접수가 마감된 노래책에도 "신청곡 보내기"가 똑같이 보입니다. 접수 중인 노래책을 구분하고 위로 올립니다.
2. **첫 화면 조회 줄이기** — `SongbookSelectPage`가 노래책마다 곡의 모든 열을 가사까지 조회합니다. 검색에 쓰는 열만 받도록 바꿉니다. `getByOwner`는 노래책 화면도 쓰므로 목록용 조회를 따로 만듭니다.
3. **노래책별 공유 미리보기** — 어떤 노래책을 공유해도 공통 제목과 이미지가 나옵니다. Worker에서 `/books/:id`의 메타 태그를 바꿔야 합니다.
4. **유튜브 검색 사용량 보호** — [youtube-search-quota-protection.md](youtube-search-quota-protection.md)부터 읽습니다.
5. **이름으로 숨기는 예외 제거** — 공개 설정이 배포되고 시험용 노래책을 모두 끈 뒤 `src/utils/lobbyVisibility.ts`의 이름 비교를 지웁니다. 곡이 없는 노래책을 숨기는 조건은 남깁니다.

제품 방향: 새 기능을 늘리기보다 매 방송에서 쓰는 방송인 5명을 확보하고 불편한 점을 고치는 것이 우선입니다.

## 이어서 시작하기

```sh
git fetch origin
git switch feature/book-listing   # PR이 모두 병합됐다면 main에서 새 브랜치를 만드세요
npm ci
npm run typecheck && npm run lint && npm run build
npx --yes tsx@4.20.6 --test tests/*.test.ts
```

새 대화에 붙여넣을 문장:

> AGENTS.md와 docs/HANDOFF.md를 먼저 읽고, 열린 PR과 git status를 확인해 줘. 그다음 "다음 작업 후보"의 1번을 새 브랜치에서 진행하고 초안 PR로 올려 줘. 중간마다 커밋하고 푸시해 줘. main 병합, 배포, Supabase 변경은 하지 마.

## 작업할 때 주의할 점

- 사용 한도로 끊겨도 이어갈 수 있게, 한 단계가 끝날 때마다 커밋하고 푸시합니다.
- 저장소가 공개돼 있습니다. 보안 문제의 세부 내용, 사용자 정보, 비밀키는 문서·PR·이슈에 적지 말고 소유자에게 직접 알립니다.
- 첫 화면(`/`)의 `?code=`와 `?error=`는 SOOP 연결용입니다. 다른 로그인 기능의 돌아올 주소로 쓰지 마세요.
- `src/data/releaseNotes.ts`에는 사용자에게 보이는 변경만 가장 위에 더 높은 버전으로 추가합니다.
