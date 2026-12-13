import { connectSoopChat } from "./soopChat";

// This script runs inside an opaque-origin iframe. Only its private port carries
// the short-lived SOOP token. The frame has no access to the songbook session.
const channel = new MessageChannel();
const port = channel.port1;
const ended = () => port.postMessage({ type: "closed" });
port.onmessage = async ({ data }) => {
  port.onmessage = null;
  try {
    const room = await connectSoopChat(data.clientId, data.accessToken,
      (request) => port.postMessage({ type: "request", request }), ended);
    port.onmessage = () => room.close();
    port.postMessage({ type: "ready", channelId: room.channelId });
  } catch {
    ended();
  }
};
window.parent.postMessage("soop-sdk-port", "*", [channel.port2]);
