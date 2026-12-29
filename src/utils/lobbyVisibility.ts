// Directory curation only. Direct book links and ownership are independent.
export function listedBook(title: string, songCount: number) {
  return songCount > 0 && title.normalize("NFKC").replace(/\s+/g,"").toLowerCase() !== "test용노래책";
}

export function requestAction(accepting: boolean | null | undefined) {
  return accepting == null ? "접수 상태 확인" : accepting ? "신청곡 보내기" : "대기열 보기";
}

// Call only after the directory and visibility rules have both loaded.
export async function loadListedCards<T>(tasks: Promise<T>[]) {
  const results = await Promise.allSettled(tasks);
  const cards = results.flatMap(result => result.status === "fulfilled" ? [result.value] : []);
  return { cards, incomplete: cards.length !== results.length };
}
