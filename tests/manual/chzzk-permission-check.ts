import { createServer } from "node:http";
import { createRequire } from "node:module";
import {
  ChzzkApiError,
  createChzzkAuthorizationAttempt,
  createChzzkReadApi,
  verifyChzzkChatPermission,
  type ChzzkProbeSocket,
} from "../../src/server/chzzkApi";

const origin = "http://localhost:43617";
const callbackPath = "/chzzk/callback";

function run() {
  const clientId = process.env.CHZZK_CLIENT_ID?.trim();
  const clientSecret = process.env.CHZZK_CLIENT_SECRET?.trim();
  if (!clientId || !clientSecret) {
    console.error("CHZZK_CLIENT_ID와 CHZZK_CLIENT_SECRET을 실행 환경에 설정하세요.");
    process.exitCode = 1;
    return;
  }

  const require = createRequire(import.meta.url);
  let connect: (url: string, options: object) => ChzzkProbeSocket;
  try {
    if (require("socket.io-client/package.json").version !== "2.0.3") throw new Error();
    connect = require("socket.io-client");
  } catch {
    console.error("검증용 작업 환경에 socket.io-client@2.0.3을 설치하세요.");
    process.exitCode = 1;
    return;
  }

  const attempt = createChzzkAuthorizationAttempt({ clientId, clientSecret, redirectUri: origin + callbackPath });
  const server = createServer(async (request, response) => {
    response.setHeader("Cache-Control", "no-store");
    response.setHeader("Referrer-Policy", "no-referrer");
    response.setHeader("Content-Type", "text/plain; charset=utf-8");

    if (request.method !== "GET" || request.headers.host !== "localhost:43617" || !request.url?.startsWith("/")) {
      response.writeHead(400).end("잘못된 요청입니다.");
      return;
    }
    const url = new URL(origin + request.url);
    if (url.pathname === "/") {
      response.writeHead(302, { Location: attempt.url }).end();
      return;
    }
    if (url.pathname !== callbackPath) {
      response.writeHead(404).end();
      return;
    }

    try {
      const token = await attempt.finish(url);
      await verifyChzzkChatPermission(createChzzkReadApi(token), (url) =>
        connect(url.href, { reconnection: false, forceNew: true, timeout: 3000, transports: ["websocket"] }),
      );
      const message = "본인 치지직 채널 확인과 채팅 읽기 구독 검증을 완료했습니다.";
      response.writeHead(200).end(message);
      console.log(message);
      stop();
    } catch (error) {
      if (error instanceof ChzzkApiError && error.stage === "callback" && error.status === 400) {
        response.writeHead(400).end("인증 요청이 유효하지 않거나 만료되었습니다.");
        return;
      }
      const message = error instanceof ChzzkApiError ? error.message : "치지직 연결 검증에 실패했습니다.";
      response.writeHead(502).end(message);
      console.error(message);
      process.exitCode = 1;
      stop();
    }
  });

  function stop() {
    clearTimeout(timeout);
    server.close();
  }
  const timeout = setTimeout(() => {
    console.error("치지직 인증 확인 시간이 만료되었습니다.");
    process.exitCode = 1;
    stop();
  }, 10 * 60_000);
  server.on("error", () => {
    clearTimeout(timeout);
    console.error("치지직 검증용 로컬 서버를 열 수 없습니다.");
    process.exitCode = 1;
  });
  server.listen(43617, "127.0.0.1", () => console.log(`같은 컴퓨터의 브라우저에서 ${origin} 열기`));
}

run();
