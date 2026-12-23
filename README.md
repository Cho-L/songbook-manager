# 송북매니저

노래 방송을 하는 스트리머와 버튜버를 위한 웹 노래책입니다. 시청자는 부를 수 있는 곡을 골라 신청하고, 방송인은 대기열에서 곡을 열어 OBS에 가사와 한글 발음을 함께 띄울 수 있습니다.

[송북매니저 열기](https://songbook-manager.sbook.workers.dev/) · [가입 없이 샘플 방송 체험](https://songbook-manager.sbook.workers.dev/broadcast-demo) · [사용 가이드](https://songbook-manager.sbook.workers.dev/guide)

![송북매니저 첫 화면에서 방송인은 체험을 시작하고 시청자는 공개 노래책을 검색합니다](docs/screenshots/lobby.jpg)

## 처음이라면

**방송인**은 **샘플 방송 체험**에서 다음 곡으로 넘어가 보세요. 화면에 나가는 자막과 대기열이 어떻게 바뀌는지 확인할 수 있습니다. 내 방송을 준비할 때는 **무료로 시작하기**에서 가입하고, 노래책에 곡을 등록한 다음 시청자에게 링크를 공유하세요.

**시청자**는 로그인 없이 방송인의 노래책을 열 수 있습니다. 신청을 받는 노래책에서 곡을 고르고 닉네임을 입력해 신청하세요. 채팅 접수가 켜진 방송에서는 채팅창에 `!신청 곡제목`을 보내도 됩니다.

![샘플 방송에서 자막 미리보기와 진행 플레이리스트, 신청곡 대기열을 함께 보는 화면](docs/screenshots/demo.jpg)

## 이렇게 설계한 이유

방송 중에는 채팅에서 신청을 찾고, 곡을 확인하고, 다음 자막을 준비하는 일이 한꺼번에 몰립니다. 반복해서 하는 확인은 줄이고 선곡과 재생 시점은 방송인이 직접 결정할 수 있게 했습니다.

| 방송 중 생기는 일 | 송북매니저에서 하는 일 |
| --- | --- |
| 노래하는 동안 채팅 신청을 놓치기 쉽습니다. | 치지직이나 SOOP을 연결하고 접수를 켜면 한 곡으로 특정된 신청이 대기열에 바로 들어갑니다. 재생은 방송인이 시작합니다. |
| 다음 곡을 시청자와 함께 고르고 싶습니다. | 투표를 열고 후보 번호를 안내합니다. 연동한 채팅에서 `!투표 1`처럼 참여할 수 있습니다. |
| 일본어 원문만으로 따라 부르기 어렵습니다. | 싱크 가사에 한글 발음을 생성하고 검토한 뒤 OBS에 표시할 줄을 고릅니다. 직접 입력한 번역도 함께 표시할 수 있습니다. |
| 다시보기에서 곡마다 시작 시간을 찾기 어렵습니다. | 녹화를 시작할 때 **신청곡 대기열 → 통계 → 방송 챕터 → 지금부터 기록**을 누르면 같은 브라우저에서 MR 재생 시점을 기록합니다. |

<details>
<summary>가이드에서 일본어 자막 설정 찾기</summary>

![사용 가이드에서 일본어 가사와 한글 발음 항목을 펼친 모습](docs/screenshots/guide.jpg)

</details>

화면 예시에는 샘플 데이터를 사용했습니다. OBS 브라우저 소스 주소는 방송인 본인만 보관하세요.

## 로컬에서 실행하기

Node.js 24와 npm을 권장합니다. 저장소 루트에서 실행하세요.

```sh
npm ci
npm run dev
```

개발 서버가 출력한 주소에 `/broadcast-demo`를 붙이면 샘플 방송을 볼 수 있습니다. 로그인과 데이터베이스 연동을 시험하려면 별도 개발용 Supabase 프로젝트를 준비하고 `.env.example`을 참고해 `.env.local`에 `VITE_SUPABASE_URL`과 `VITE_SUPABASE_ANON_KEY`를 설정하세요. `VITE_`로 시작하는 값은 브라우저에 공개되므로 서버 비밀키를 넣지 마세요.

프런트엔드는 React 19, TypeScript, Vite로 구성합니다. 운영 환경에서는 Cloudflare Workers가 정적 파일과 API를 제공하고 Supabase가 인증과 데이터 저장을 담당합니다. 채팅 연동 등 서버 설정이 필요한 기능은 Vite 개발 서버만으로 검증할 수 없습니다.

### 검사와 빌드

```sh
npm run typecheck
npm run lint
npx tsx --test tests/*.test.ts
npm run build
```

### 기능별 문서

[신청곡 설정](docs/song-requests-deploy.md) · [SOOP 채팅](docs/soop-chat.md) · [실시간 투표](docs/live-polls.md) · [OBS 오버레이](docs/overlay-studio-deploy.md) · [방송 챕터](docs/broadcast-chapters.md)
