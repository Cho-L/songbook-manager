import { isUuid } from "./songRequest";

export type PublicPoll = {
  id: string;
  closed: boolean;
  seconds: number;
  options: { title: string; artist: string; votes: number }[];
};

// null means no poll. An absent or malformed snapshot falls back to the standalone poll.
export function publicPoll(value: unknown): PublicPoll | null | undefined {
  if (value === null) return null;
  if (!value || typeof value !== "object") return;
  const { id, closed, seconds, options } = value as PublicPoll;
  if (!isUuid(id) || typeof closed !== "boolean" || !Number.isSafeInteger(seconds) || seconds < 0 ||
      !Array.isArray(options) || options.length < 2 || options.length > 5) return;
  const safe: PublicPoll["options"] = [];
  for (const item of options) {
    if (!item || typeof item.title !== "string" || typeof item.artist !== "string" ||
        !Number.isSafeInteger(item.votes) || item.votes < 0) return;
    safe.push({ title: item.title, artist: item.artist, votes: item.votes });
  }
  return { id, closed, seconds, options: safe };
}

export interface PollSnapshot {
  book: string;
  started: number;
  poll: PublicPoll | null;
}

export function viewerRefreshMs(snapshot?: PollSnapshot) {
  return snapshot?.poll && !snapshot.poll.closed ? 10000 : 12000;
}
