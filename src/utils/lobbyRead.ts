type Stage = "directory" | "visibility";

export class LobbyReadError extends Error {
  readonly status: number;
  constructor(status: number) {
    super(status === 0 ? "네트워크 연결을 확인하고 다시 시도해 주세요."
      : status === 408 || status === 504 ? "목록 조회 시간이 길어졌어요. 잠시 후 다시 시도해 주세요."
      : status === 429 ? "요청이 많아요. 잠시 후 다시 시도해 주세요."
      : status >= 500 ? "서버에서 목록을 가져오지 못했어요. 잠시 후 다시 시도해 주세요."
      : "노래책 목록을 불러오지 못했어요.");
    this.status = status;
  }
}

// Only the two read-only lobby lookups use this policy. Disable SDK retries there.
export async function readLobby<T>(
  stage: Stage, read: (signal: AbortSignal) => Promise<T>, parent: AbortSignal,
  onRetry: () => void, delays = [500, 1200], timeout = 6000,
): Promise<T> {
  for (let attempt = 0; ; attempt++) {
    parent.throwIfAborted();
    const controller = new AbortController();
    const stop = () => controller.abort();
    parent.addEventListener("abort", stop, { once: true });
    const timer = setTimeout(stop, timeout);
    try {
      const result = await read(controller.signal);
      if (controller.signal.aborted) throw new LobbyReadError(408);
      return result;
    } catch (cause) {
      parent.throwIfAborted();
      const error = controller.signal.aborted ? new LobbyReadError(408) : cause;
      const status = error instanceof LobbyReadError ? error.status : null;
      // Never log raw responses, URLs or identifiers.
      console.warn("[lobby]", { stage, status, attempt: attempt + 1 });
      if (attempt >= delays.length || status === null ||
          ![0, 408, 500, 502, 503, 504, 520, 521, 522, 523, 524].includes(status)) throw error;
    } finally {
      clearTimeout(timer);
      parent.removeEventListener("abort", stop);
    }
    onRetry();
    await new Promise<void>(resolve => setTimeout(resolve, delays[attempt]));
  }
}
