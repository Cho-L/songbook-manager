import type { PublicQueue } from "./songRequest";

export function queueLabel(queue?: PublicQueue | null) {
  if (queue === undefined) return "접수 확인 중";
  if (queue === null) return "접수 상태 미확인";
  const count = queue.queue.filter(item => item.status === "approved").length;
  return (queue.accepting ? "신청 접수 중" : "접수 마감") + " · 재생 대기 " + count + "곡";
}

export function songQueueStatus(queue?: PublicQueue | null) {
  const byId = new Map<string, "playing" | "queued">();
  const byText = new Map<string, "playing" | "queued">();
  for (const q of queue?.queue ?? []) {
    const st = q.status === "playing" ? "playing" : "queued";
    if (q.songId) byId.set(q.songId, st);
    else byText.set(`${q.title}\u0000${q.artist}`, st);
  }
  const pend = new Set(queue?.pendingSongIds ?? []);
  return (s: { id: string; title: string; artist: string }): "playing" | "queued" | "pending" | null =>
    byId.get(s.id) ?? byText.get(`${s.title}\u0000${s.artist}`) ?? (pend.has(s.id) ? "pending" : null);
}

export function songRequestAction(queue: PublicQueue | null | undefined, song: { id: string; title: string; artist: string }) {
  const status = songQueueStatus(queue)(song);
  const label = status === "playing" ? "재생 중" : status === "queued" ? "재생 대기" :
    status === "pending" ? "확인 대기" : queue === undefined ? "접수 확인 중" :
    queue === null ? "접수 상태 미확인" : !queue.accepting ? "접수 마감" : null;
  return label ? { label: label + " · 대기열 보기", canRequest: false }
    : { label: "이 곡 신청하기", canRequest: true };
}
