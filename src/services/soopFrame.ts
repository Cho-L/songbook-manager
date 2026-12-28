import { watchSoopRoom } from "./soopRoom";

const channel = new MessageChannel();
const port = channel.port1;
port.onmessage = ({ data }) => watchSoopRoom(port, data.clientId, data.accessToken);
window.parent.postMessage("soop-sdk-port", "*", [channel.port2]);
