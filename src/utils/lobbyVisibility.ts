// Directory curation only. Direct book links and ownership are independent.
export function listedBook(title: string, songCount?: number) {
  return (songCount === undefined || songCount > 0) && title.normalize("NFKC").replace(/\s+/g,"").toLowerCase() !== "test용노래책";
}

export function requestAction(accepting: boolean | null | undefined) {
  return accepting == null ? "접수 상태 확인" : accepting ? "신청곡 보내기" : "대기열 보기";
}

// Start a bounded number of reads. A slow book must not block completed cards.
export async function loadListedCards<T>(
  tasks: (() => Promise<T>)[], signal: AbortSignal, publish: (card: T) => void,
) {
  let next = 0;
  let incomplete = false;
  async function worker() {
    while (!signal.aborted && next < tasks.length) {
      const task = tasks[next++];
      let card: T;
      try {
        card = await task();
      } catch {
        incomplete = true;
        continue;
      }
      if (!signal.aborted) publish(card);
    }
  }
  await Promise.all(Array.from({ length: Math.min(4, tasks.length) }, worker));
  return { incomplete };
}
