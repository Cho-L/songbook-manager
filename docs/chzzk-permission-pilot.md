# 치지직 API 권한 검증

치지직 개발자 센터에서 테스트 앱을 등록하고 아래 값을 설정합니다.

- Redirect URI는 `http://localhost:43617/chzzk/callback`입니다. 등록한 값과 실제 접속 주소가 일치해야 합니다.
- 권한은 **유저 정보 조회**, **채팅 메시지 조회** 두 개입니다.
- 실행 환경에 `CHZZK_CLIENT_ID`, `CHZZK_CLIENT_SECRET`을 설정합니다. 시크릿은 저장소나 채팅에 입력하지 않습니다.

검증을 실행할 컴퓨터에서 다음 명령을 사용합니다.

```sh
npm install --no-save --package-lock=false socket.io-client@2.0.3
npx --yes tsx@4.20.6 tests/manual/chzzk-permission-check.ts
```

스크립트와 같은 컴퓨터의 브라우저에서 `http://localhost:43617`을 열고 테스트 방송 계정으로 로그인해 동의합니다. 브라우저에 검증 완료가 나오면 유저 정보 API로 확인한 채널과 치지직이 실제로 채팅 구독을 승인한 채널이 일치한 것입니다. 검증이 끝나면 연결을 닫으며, 토큰이나 채팅을 저장하거나 신청 대기열을 변경하지 않습니다.

권한이 거부되면 터미널에 나오는 단계와 상태 코드를 확인합니다. `channel`은 유저 정보 조회, `chat`은 읽기 권한의 구독 확인 단계입니다. 채팅에 답장을 보내는 권한은 요청하지 않습니다.

[치지직 개발자 센터](https://developers.chzzk.naver.com/)
