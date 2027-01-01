import { SoopScriptLoadError } from "../src/services/soopChat.ts";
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

for (const outcome of ["recover", "cancel", "auth", "exhaust"] as const) {
  test("SOOP SDK download recovery " + outcome, async t => {
    t.mock.timers.enable({ apis: ["setTimeout"] });
    const events: string[] = [];
    const port = { postMessage: ({ type }: { type: string }) => events.push(type) } as unknown as MessagePort;
    const attempts: Parameters<typeof connectSoopChat>[] = [];
    watchSoopRoom(port, "client", "fixture", async (...args) => {
      attempts.push(args);
      if (attempts.length > 1 && outcome === "auth") throw new Error("auth");
      if (attempts.length === 2 || (attempts.length > 2 && outcome === "exhaust")) throw new SoopScriptLoadError();
      return { channelId: "host", close() {} };
    });
    await Promise.resolve();
    attempts[0][3](true);
    t.mock.timers.tick(3000);
    await Promise.resolve();
    if (outcome === "cancel") port.onmessage?.call(port, {} as MessageEvent);
    t.mock.timers.tick(6000);
    await Promise.resolve();
    t.mock.timers.tick(30000);
    assert.equal(attempts.length, outcome === "cancel" || outcome === "auth" ? 2 : 3);
    assert.deepEqual(events, ["ready", "recovering", ...(outcome === "cancel" ? [] : [outcome === "recover" ? "restored" : "closed"])]);
  });
}

for (const outcome of ["online", "cancel", "timeout"] as const) {
  test("SOOP offline recovery " + outcome, async t => {
    t.mock.timers.enable({ apis: ["setTimeout"] });
    const browser = new EventTarget();
    let online = false;
    const globals = {
      navigator: { get onLine() { return online; } },
      addEventListener: browser.addEventListener.bind(browser),
      removeEventListener: browser.removeEventListener.bind(browser),
    };
    for (const [name, value] of Object.entries(globals)) {
      const previous = Object.getOwnPropertyDescriptor(globalThis, name);
      Object.defineProperty(globalThis, name, { configurable: true, value });
      t.after(() => {
        if (previous) Object.defineProperty(globalThis, name, previous);
        else Reflect.deleteProperty(globalThis, name);
      });
    }
    const events: string[] = [];
    const port = { postMessage: ({ type }: { type: string }) => events.push(type) } as unknown as MessagePort;
    const attempts: Parameters<typeof connectSoopChat>[] = [];
    watchSoopRoom(port, "client", "fixture", async (...args) => {
      attempts.push(args);
      return { channelId: "host", close() {} };
    });
    await Promise.resolve();
    attempts[0][3](true);
    t.mock.timers.tick(3000);
    assert.equal(attempts.length, 1);
    if (outcome === "cancel") port.onmessage?.call(port, {} as MessageEvent);
    if (outcome === "timeout") t.mock.timers.tick(30000);
    online = true;
    browser.dispatchEvent(new Event("online"));
    browser.dispatchEvent(new Event("online"));
    await Promise.resolve();
    assert.equal(attempts.length, outcome === "online" ? 2 : 1);
    assert.deepEqual(events, ["ready", "recovering", ...(outcome === "cancel" ? [] : [outcome === "online" ? "restored" : "closed"])]);
  });
}
