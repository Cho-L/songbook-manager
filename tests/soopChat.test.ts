import assert from "node:assert/strict";
import test from "node:test";
import { connectSoopChat } from "../src/services/soopChat.ts";

const request = { userId: "viewer", userNickname: "닉네임", message: "!신청 별" };

function fixture() {
  let closed = 0;
  let disconnected = 0;
  const requests: Parameters<Parameters<typeof connectSoopChat>[2]>[0][] = [];
  class SDK {
    ready!: () => void;
    error!: () => void;
    end!: () => void;
    message!: (action: string, data: unknown) => void;
    constructor(clientId: string) { assert.equal(clientId, "client"); }
    setAuth(token: string) { assert.equal(token, "access"); }
    handleReady(fn: typeof this.ready) { this.ready = fn; }
    handleChatClosed(fn: typeof this.end) { this.end = fn; }
    handleError(fn: typeof this.error) { this.error = fn; }
    handleMessageReceived(fn: typeof this.message) { this.message = fn; }
    async connect(): Promise<unknown> { this.ready(); return true; }
    async getRoomInfo(): Promise<{ bjId: unknown }> { return { bjId: "streamer" }; }
    disconnect() { disconnected++; this.end(); }
  }
  const sdk = new SDK("client");
  class LoaderSdk extends SDK {
    constructor(clientId: string) { super(clientId); return sdk; }
  }
  const connect = () => connectSoopChat("client", "access", event => requests.push(event),
    () => { closed++; }, async () => LoaderSdk);
  return { sdk, requests, connect, counts: () => ({ closed, disconnected }) };
}

test("waits for actual room entry and forwards only viewer song requests", async () => {
  const { sdk, connect, requests, counts } = fixture();
  sdk.connect = async () => {
    sdk.message("MESSAGE", request);
    setImmediate(() => sdk.ready());
    return true;
  };
  const session = await connect();
  assert.equal(session.channelId, "streamer");
  sdk.message("ADMIN_NOTICE", request);
  sdk.message("MANAGER_MESSAGE", request);
  sdk.message("MESSAGE", null);
  sdk.message("MESSAGE", { ...request, message: "!신청 " + "a".repeat(301) });
  for (const message of ["일반 채팅", "!신청", "!신청취소", "앞 !신청 곡", 42]) {
    sdk.message("MESSAGE", { ...request, message });
  }
  sdk.message("MESSAGE", { ...request, userId: "" });
  sdk.message("MESSAGE", { ...request, userStatus: { isGuest: true } });
  sdk.message("MESSAGE", { ...request, message: "  ！신청 별　" });
  assert.equal(requests.length, 1);
  const { receivedAt, ...event } = requests[0];
  assert.ok(Number.isSafeInteger(receivedAt));
  assert.deepEqual(event, { senderId: "viewer", nickname: "닉네임", message: "!신청 별" });
  session.close();
  session.close();
  sdk.message("MESSAGE", request);
  assert.equal(requests.length, 1);
  assert.deepEqual(counts(), { closed: 0, disconnected: 1 });
});

for (const reason of ["end", "error"] as const) {
  test(reason + " aborts a pending connection even if connect never settles", async () => {
    const { sdk, connect, counts } = fixture();
    sdk.connect = () => { sdk[reason](); return new Promise(() => {}); };
    await assert.rejects(connect(), /soop_connection_failed/);
    assert.deepEqual(counts(), { closed: 0, disconnected: 1 });
  });
  test(reason + " closes a live connection only once", async () => {
    const { sdk, connect, requests, counts } = fixture();
    const session = await connect();
    sdk[reason]();
    sdk.message("MESSAGE", request);
    sdk.error();
    session.close();
    assert.equal(requests.length, 0);
    assert.deepEqual(counts(), { closed: 1, disconnected: 1 });
  });
}

test("rejects an invalid broadcaster and disconnects during room lookup", async () => {
  for (const bjId of [null, 123, "  ", "interrupted"]) {
    const { sdk, connect, counts } = fixture();
    sdk.getRoomInfo = async () => {
      if (bjId === "interrupted") sdk.end();
      return { bjId };
    };
    await assert.rejects(connect(), /soop_connection_failed/);
    assert.deepEqual(counts(), { closed: 0, disconnected: 1 });
  }
});

test("does not propagate raw SDK errors or load without credentials", async () => {
  let loads = 0;
  const loader = async () => { loads++; throw new Error("secret"); };
  await assert.rejects(connectSoopChat("client", "", () => {}, () => {}, loader), /soop_credentials_missing/);
  assert.equal(loads, 0);
  await assert.rejects(connectSoopChat("client", "token", () => {}, () => {}, loader),
    { message: "soop_connection_failed" });
});

test("fails promptly if connect reports failure before joining", async () => {
  const { sdk, connect, counts } = fixture();
  sdk.connect = async () => false;
  await assert.rejects(connect(), /soop_connection_failed/);
  assert.deepEqual(counts(), { closed: 0, disconnected: 1 });
});

test("a SOOP self QUIT ends the session even if chat closed is delayed", async () => {
  const { sdk, connect, counts, requests } = fixture();
  await connect();
  sdk.message("OUT", {});
  sdk.message("MESSAGE", request);
  sdk.message("QUIT", {});
  sdk.message("MESSAGE", request);
  sdk.end();
  assert.equal(requests.length, 1);
  assert.deepEqual(counts(), { closed: 1, disconnected: 1 });
});

test("SOOP forwards only valid vote commands without the viewer nickname", async () => {
  const { sdk, connect, requests } = fixture();
  const session = await connect();
  for (const message of ["!투표 0", "!투표 6", "!투표 1 추가", "!투표 12", " ！투표　２ "]) {
    sdk.message("MESSAGE", { ...request, message });
  }
  session.close();
  assert.equal(requests.length, 1);
  assert.equal(requests[0].message, "!투표 2");
  assert.equal(requests[0].nickname, "투표");
});

test("compact song commands pass through the SOOP SDK but control commands do not",async()=>{
  const {sdk,connect,requests}=fixture();
  const session=await connect();
  for (const message of ["!신청취소","!신청목록","!신청취소!","!신청별"]) {
    sdk.message("MESSAGE",{...request,message});
  }
  assert.deepEqual(requests.map(r=>r.message),["!신청별"]);
  session.close();
});
