import { requestQuery } from "../utils/chatCommand";
import { parseChatVote } from "../utils/chatVote";
// Run only inside the dedicated SOOP frame. One frame owns one SDK session.
interface SoopSdk {
  init?(): void;
  setAuth(token: string): void;
  handleReady(callback: () => void): void;
  handleChatClosed(callback: () => void): void;
  handleError(callback: () => void): void;
  handleMessageReceived(callback: (action: string, data: unknown) => void): void;
  connect(): Promise<unknown>;
  getRoomInfo(): { bjId: unknown } | Promise<{ bjId: unknown }>;
  disconnect(): void | Promise<void>;
}

type Constructor = new (clientId: string) => SoopSdk;
type RequestEvent = { senderId: string; nickname: string; message: string; receivedAt: number };

export class SoopScriptLoadError extends Error {}

function loadSdk(): Promise<Constructor> {
  return new Promise((resolve, reject) => {
    const script = document.createElement("script");
    script.src = "https://static.sooplive.com/build/chat-sdk/sooplive-chat-sdk.js";
    script.referrerPolicy = "no-referrer";
    script.onload = () => {
      const sdk = (window as Window & { SOOP?: { ChatSDK?: Constructor } }).SOOP?.ChatSDK;
      if (sdk) resolve(sdk);
      else reject(new Error("sdk_unavailable"));
    };
    script.onerror = () => reject(new SoopScriptLoadError("sdk_unavailable"));
    document.head.append(script);
  });
}

export async function connectSoopChat(
  clientId: string,
  accessToken: string,
  onRequest: (event: RequestEvent) => void,
  onClosed: (retryable: boolean) => void,
  loader: () => Promise<Constructor> = loadSdk,
): Promise<{ channelId: string; close: () => void }> {
  if (!clientId.trim() || !accessToken.trim()) throw new Error("soop_credentials_missing");

  let sdk: SoopSdk | undefined;
  let active = false;
  let closed = false;
  let fail!: () => void;
  const interrupted = new Promise<never>((_, reject) => {
    fail = () => reject(new Error("soop_connection_closed"));
  });
  function close() {
    if (closed) return;
    closed = true;
    try {
      void Promise.resolve(sdk?.disconnect()).catch(() => {});
    } catch {
      // The SDK may already have torn down the socket.
    }
  }
  function interruptedBySdk(retryable = false) {
    if (closed) return;
    close();
    if (active) onClosed(retryable);
    else fail();
  }
  const timer = setTimeout(interruptedBySdk, 20_000);
  try {
    const ChatSDK = await Promise.race([loader(), interrupted]);
    sdk = new ChatSDK(clientId);
    sdk.init?.();
    sdk.handleChatClosed(() => interruptedBySdk());
    sdk.handleError(() => interruptedBySdk(true));
    // The current SDK resolves connect() before the socket joins the room.
    const ready = new Promise<void>((resolve) => sdk!.handleReady(() => resolve()));
    sdk.handleMessageReceived((action, data) => {
      // QUIT is this connection leaving. OUT refers to other participants.
      if (action === "QUIT") return interruptedBySdk();
      if (closed || !active || action !== "MESSAGE" || !data || typeof data !== "object") return;
      const { userId, userNickname, message, userStatus } = data as Record<string, unknown>;
      if (typeof userId !== "string" || !userId.trim()
        || typeof userNickname !== "string" || !userNickname.trim()
        || typeof message !== "string" || (userStatus as { isGuest?: boolean })?.isGuest) return;
      const command = message.normalize("NFKC").trim();
      const vote = parseChatVote(command);
      if (command.length > 300 || (!vote && !requestQuery(command))) return;
      onRequest({ senderId: userId.trim(), nickname: vote ? "투표" : userNickname.trim(), message: command, receivedAt: Date.now() });
    });
    sdk.setAuth(accessToken);
    if (closed) throw new Error();
    const connected = await Promise.race([sdk.connect(), interrupted]);
    if (closed || connected === false) throw new Error();
    await Promise.race([ready, interrupted]);
    if (closed) throw new Error();
    const room = await Promise.race([sdk.getRoomInfo(), interrupted]);
    if (closed || typeof room?.bjId !== "string" || !room.bjId.trim()) throw new Error();
    active = true;
    return { channelId: room.bjId.trim(), close };
  } catch (error) {
    close();
    if (error instanceof SoopScriptLoadError) throw error;
    throw new Error("soop_connection_failed");
  } finally {
    clearTimeout(timer);
  }
}
