import test from "node:test";
import assert from "node:assert/strict";
import { watchSoopRoom } from "../src/services/soopRoom.ts";
import type { connectSoopChat } from "../src/services/soopChat.ts";

for (const outcome of ["same","different","quit","cancel"] as const) {
  test("SOOP frame recovery "+outcome,async t=>{
    t.mock.timers.enable({apis:["setTimeout"]});
    const events:string[]=[];
    const port = {postMessage:({type}:{type:string})=>events.push(type)} as unknown as MessagePort;
    const listeners:Parameters<typeof connectSoopChat>[]=[];
    watchSoopRoom(port,"client","fixture",async (...args)=>{
      listeners.push(args);
      return {channelId:listeners.length===2 && outcome==="different" ? "other":"host",close(){}};
    });
    await Promise.resolve();
    listeners[0][3](outcome!=="quit");
    if(outcome==="cancel") port.onmessage?.call(port,{} as MessageEvent);
    t.mock.timers.tick(3000);
    await Promise.resolve();
    const request={message:"!신청별",nickname:"fake",senderId:"fake",receivedAt:Date.now()};
    listeners[0][2](request);
    listeners[1]?.[2](request);
    if(outcome==="same") assert.deepEqual(events,["ready","recovering","restored","request"]);
    if(outcome==="different") assert.deepEqual(events,["ready","recovering","closed"]);
    if(outcome==="quit") assert.deepEqual(events,["ready","closed"]);
    if(outcome==="cancel") assert.equal(listeners.length,1);
  });
}
