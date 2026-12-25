import { LyricsApiError, isAbort } from "./errors";

/**
 * LRCLIB는 짧은 시간에 요청이 몰리면 429를 돌려준다. 잠깐 쉬면 바로 풀리므로(2026-12-25 실측)
 * 처음 몇 번은 바로 보내고 그다음부터 간격을 둔다. 제한은 IP마다 걸리므로 앱 전체가 하나를 함께 쓴다.
 */
export interface LimiterOptions { burst?: number; intervalMs?: number; retryDelayMs?: number; retries?: number; maxWaitMs?: number;
  now?: () => number; sleep?: (ms: number) => Promise<void> }

export class RequestLimiter {
  private nextFree = 0;
  private options: Required<LimiterOptions>;
  constructor(options: LimiterOptions = {}) {
    this.options = { burst: 3, intervalMs: 800, retryDelayMs: 2000, retries: 2, maxWaitMs: 8000, now: Date.now,
      sleep: (ms) => new Promise((resolve) => setTimeout(resolve, ms)), ...options };
  }

  /** 429이면 서버가 정한 시간(없으면 2초)만큼 쉬고 다시 시도한다. 오래 기다리라는 응답은 그대로 실패로 돌려준다. */
  async run<T>(call: () => Promise<T>): Promise<T> {
    const { retries, retryDelayMs, maxWaitMs, now, sleep } = this.options;
    for (let attempt = 0; ; attempt++) {
      await this.takeTurn();
      try {
        return await call();
      } catch (error) {
        if (isAbort(error) || !(error instanceof LyricsApiError) || error.kind !== "rate-limit" || attempt >= retries) throw error;
        const wait = error.retryAfterRequested && error.retryAt ? error.retryAt - now() : retryDelayMs * (attempt + 1);
        if (wait > maxWaitMs) throw error;
        // 기다리는 동안 다른 검색도 요청을 보내지 않게 다음 차례를 함께 미룬다.
        this.nextFree = Math.max(this.nextFree, now() + wait + (this.options.burst - 1) * this.options.intervalMs);
        await sleep(Math.max(0, wait));
      }
    }
  }

  private async takeTurn(): Promise<void> {
    const { burst, intervalMs, now, sleep } = this.options;
    const time = now();
    this.nextFree = Math.max(this.nextFree, time) + intervalMs;
    const wait = this.nextFree - time - burst * intervalMs;
    if (wait > 0) await sleep(wait);
  }
}

export const lrclibLimiter = new RequestLimiter();
