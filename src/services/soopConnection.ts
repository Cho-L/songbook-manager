import { authService } from "./authService";
import { startSoop, type SoopState } from "./soopSession";

/**
 * SOOP 채팅은 브라우저가 직접 받는다. 신청곡 관리 화면이 연결을 갖고 있으면 '재생'으로
 * 화면이 바뀔 때 끊기므로, 화면과 무관하게 탭 하나에 연결 하나를 여기서 유지한다.
 * 새로고침하거나 탭을 닫으면 끝난다.
 */
export interface SoopConnection {
  book: string;
  clientId: string;
  state: SoopState;
}

const idle: SoopConnection = { book: "", clientId: "", state: {} };
let snapshot = idle;
let session: ReturnType<typeof startSoop>;
let stopAuth: (() => void) | undefined;
const watchers = new Set<() => void>();
const queued = new Set<(book: string) => void>();

function publish(next: SoopConnection) {
  snapshot = next;
  watchers.forEach((watch) => watch());
}

export const soopConnection = {
  get: () => snapshot,
  subscribe(watch: () => void) {
    watchers.add(watch);
    return () => void watchers.delete(watch);
  },
  /** 채팅 신청이 대기열에 들어갔을 때 알린다. */
  onQueued(listener: (book: string) => void) {
    queued.add(listener);
    return () => void queued.delete(listener);
  },
  connect(book: string, clientId: string) {
    session?.close();
    stopAuth?.();
    session = startSoop(book, clientId, (state) => publish({ book, clientId, state }),
      () => queued.forEach((listener) => listener(book)));
    // 로그아웃하거나 계정이 바뀌면 이전 계정의 연결을 남기지 않는다.
    stopAuth = authService.onAuthStateChange((user) => {
      if (user !== book) soopConnection.clear();
    });
  },
  toggle: () => void session?.toggle(),
  disconnect: () => session?.close(),
  /** 연결을 끊고 남은 안내도 지운다. */
  clear() {
    session?.close();
    session = undefined;
    stopAuth?.();
    stopAuth = undefined;
    publish(idle);
  },
};
