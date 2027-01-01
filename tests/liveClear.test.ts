import assert from "node:assert/strict";
import test from "node:test";
import { LIVE_STORAGE_KEY, subscribeLive } from "../src/utils/liveBroadcast";

test("a delayed clear cannot erase newer lyrics from another tab or a later song", t => {
  const events = new EventTarget();
  const messages = new EventTarget();
  for (const [name, value] of Object.entries({
    window: events, BroadcastChannel: class { constructor() { return messages; } },
  })) {
    const previous = Object.getOwnPropertyDescriptor(globalThis, name);
    Object.defineProperty(globalThis, name, { configurable: true, value });
    t.after(() => {
      if (previous) Object.defineProperty(globalThis, name, previous);
      else Reflect.deleteProperty(globalThis, name);
    });
  }
  const changes: (string | null)[] = [];
  const off = subscribeLive(s => changes.push(s?.lines[0] ?? null), undefined, "book");
  const send = (sid: string, ts: number, text?: string) => {
    const state = { v: 1, bookId: "book", ts, lines: [text] };
    const data = text ? { type: "state", sid, ts, state } : { type: "clear", sid, ts, bookId: "book" };
    messages.dispatchEvent(new MessageEvent("message", { data }));
    return JSON.stringify({ sid, state });
  };
  const old = send("A", 1, "old");
  const first = send("B", 2, "first");
  send("A", 3);
  send("B", 4, "second");
  for (const oldValue of [old, first]) {
    events.dispatchEvent(Object.assign(new Event("storage"), {key: LIVE_STORAGE_KEY, oldValue, newValue: null}));
  }
  send("B", 5);
  off();
  assert.deepEqual(changes, ["old", "first", "second", null]);
});
