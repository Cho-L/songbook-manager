import { ChzzkApiError, type ChzzkProbeSocket } from "../../src/server/chzzkApi";
import { parseSongsJSON } from "../../src/utils/backup";
import { findChatRequestSongs } from "../../src/utils/search";

export function loadSongs(backup?: string) {
  const { valid, errors } = parseSongsJSON(backup ?? '[{"title":"밤편지","artist":"아이유"}]');
  if (!valid.length || errors.length) throw new Error("Invalid song backup");
  return valid.map((song, index) => ({
    ...song, id: String(index), ownerId: "local", favorite: false, createdAt: "", updatedAt: "",
  }));
}

export function waitForSongRequest(socket: ChzzkProbeSocket, channelId: string, songs: ReturnType<typeof loadSongs>) {
  return new Promise<string>((resolve, reject) => {
    function finish(message?: string) {
      clearTimeout(timer);
      socket.removeListener("CHAT", chat);
      socket.removeListener("SYSTEM", system);
      socket.removeListener("disconnect", disconnected);
      if (message) resolve(message);
      else reject(new ChzzkApiError("chat", 403));
    }

    function disconnected() {
      finish("연결이 끊어졌습니다. 다시 실행해 주세요.");
    }

    function system(raw: unknown) {
      const event = parseEvent(raw);
      if (event?.type === "revoked" || event?.type === "unsubscribed") finish();
    }

    function chat(raw: unknown) {
      const event = parseEvent(raw);
      if (!event || event.channelId !== channelId || typeof event.content !== "string") return;
      if (typeof event.senderChannelId !== "string" || !event.senderChannelId.trim()) return;
      const matches = findChatRequestSongs(songs, event.content);
      if (!matches) return;
      if (typeof event.messageTime !== "number" || !Number.isSafeInteger(event.messageTime) ||
          Math.abs(Date.now() - event.messageTime) > 300_000) {
        finish("채팅을 수신했지만 밀리초 단위 전송 시각을 확인하지 못했어요. PC 시간과 이벤트 형식을 확인해 주세요.");
        return;
      }
      if (typeof parseEvent(event.profile)?.nickname !== "string") {
        finish("채팅을 수신했지만 신청자 닉네임을 확인하지 못했어요.");
        return;
      }
      if (!matches.length) {
        console.log("신청 수신 · 일치하는 곡이 없습니다. 다른 제목으로 다시 시도하세요.");
        return;
      }
      if (matches.length > 1) {
        console.log(`신청 수신 · 후보 ${matches.length}곡입니다. !신청 제목 / 가수 로 다시 시도하세요.`);
        return;
      }
      const { title, artist } = matches[0];
      const label = `${title} / ${artist}`.replace(/\p{Cc}/gu, " ");
      finish(`신청 수신 및 곡 검색 성공 · ${label} (테스트)`);
    }

    const timer = setTimeout(() => finish("5분 안에 한 곡으로 확인된 신청이 없어 종료합니다."), 300_000);
    socket.on("CHAT", chat);
    socket.on("SYSTEM", system);
    socket.on("disconnect", disconnected);
  });
}

function parseEvent(raw: unknown): Record<string, unknown> | null {
  try {
    const value = typeof raw === "string" ? JSON.parse(raw) : raw;
    return value && typeof value === "object" ? value as Record<string, unknown> : null;
  } catch {
    return null;
  }
}
