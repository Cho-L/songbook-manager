import { requestQuery } from "../utils/chatCommand";
import { parseChatVote } from "../utils/chatVote";
import type { Song } from "../types/song";
import { findChatRequestSongs } from "../utils/search";
import { cleanRequesterName, isUuid, makeRequesterKey, type RequestSource } from "../utils/songRequest";
import { rpc, type SongRequestEnv } from "./songRequestHandler";

type ChatPlatform = Extract<RequestSource, "chzzk" | "soop">;

interface ChannelBinding {
  platform: ChatPlatform;
  channelId: string;
  bookId: string;
}

interface ChatEvent {
  platform: ChatPlatform;
  channelId: string;
  senderId: string;
  nickname: string;
  message: string;
  messageTime: number;
}

type IntakeResult =
  | { kind: "voted" | "ignored" | "unlinked" | "not-found" }
  | { kind: "ambiguous"; matches: number }
  | { kind: "pending" | "approved"; id: string }
  | { kind: "rejected"; code: string };

const channelKey = (platform: ChatPlatform, channelId: string) => JSON.stringify([platform, channelId]);


/**
 * Consume normalized events from a platform adapter after it verifies the broadcaster session.
 * Only server configuration supplies the book ID. Never expose this function to public HTTP input.
 */
export function createChatSongRequestIntake(
  bindings: readonly ChannelBinding[],
  env: SongRequestEnv,
  listSongs: (bookId: string) => Promise<Song[]>,
  fetchImpl: typeof fetch = fetch,
) {
  const bookByChannel = new Map<string, string>();
  for (const binding of bindings) {
    const key = channelKey(binding.platform, binding.channelId);
    if (!binding.channelId.trim() || !isUuid(binding.bookId) || bookByChannel.has(key)) {
      throw new Error("Invalid or duplicate channel binding");
    }
    bookByChannel.set(key, binding.bookId);
  }

  return async (event: ChatEvent): Promise<IntakeResult> => {
    const message = event.message.normalize("NFKC").trim();
    const choice = parseChatVote(message);
    if (message.length > 300 || (!choice && !requestQuery(message))) return { kind: "ignored" };
    const bookId = bookByChannel.get(channelKey(event.platform, event.channelId));
    if (!bookId) return { kind: "unlinked" };
    const name = cleanRequesterName(event.nickname);
    if ((!choice && !name) || !event.senderId.trim()) return { kind: "rejected", code: "bad_request" };
    const salt = env.REQUEST_HASH_SALT || env.SUPABASE_SERVICE_ROLE_KEY;
    if (!env.SUPABASE_URL || !env.SUPABASE_SERVICE_ROLE_KEY || !salt) {
      return { kind: "rejected", code: "not_configured" };
    }

    try {
      if (choice) {
        if (!Number.isSafeInteger(event.messageTime) || event.messageTime <= 0) {
          return { kind: "rejected", code: "bad_request" };
        }
        const identity = JSON.stringify([event.platform, event.senderId.trim()]);
        const result = await rpc(env, fetchImpl, "chat_poll_vote", {
          p_book: bookId, p_message_time: event.messageTime, p_choice: choice,
          p_key: await makeRequesterKey(identity, "chat-vote:" + bookId, salt),
        });
        if (result === "accepted") return { kind: "voted" };
        if (result === "duplicate") return { kind: "rejected", code: "duplicate_vote" };
        if (result === "invalid") return { kind: "rejected", code: "invalid_option" };
        if (result === "closed" || result === "missing") return { kind: "rejected", code: "vote_closed" };
        return { kind: "rejected", code: "server_error" };
      }
      const songs = (await listSongs(bookId)).filter((song) => song.ownerId === bookId);
      const matches = findChatRequestSongs(songs, message) ?? [];
      if (!matches.length) return { kind: "not-found" };
      if (matches.length > 1) return { kind: "ambiguous", matches: matches.length };

      if (!Number.isSafeInteger(event.messageTime) || event.messageTime <= 0 || !matches[0].updatedAt) {
        return { kind: "rejected", code: "bad_request" };
      }
      const identity = JSON.stringify(["chat", event.platform, event.channelId, event.senderId]);
      const requesterKey = await makeRequesterKey(identity, bookId, salt);
      const result = await rpc(env, fetchImpl, "submit_verified_chat_song_request", {
        p_message_time: event.messageTime,
        p_song_updated_at: matches[0].updatedAt,
        p_book_id: bookId,
        p_song_id: matches[0].id,
        p_name: name,
        p_key: requesterKey,
        p_source: event.platform,
      }) as { ok?: boolean; id?: unknown; status?: unknown; code?: unknown } | null;

      if (result?.ok && typeof result.id === "string") {
        // Older installations and rollbacks still return a pending request.
        return { kind: result.status === "approved" ? "approved" : "pending", id: result.id };
      }
      return { kind: "rejected", code: typeof result?.code === "string" ? result.code : "server_error" };
    } catch {
      return { kind: "rejected", code: "server_error" };
    }
  };
}
