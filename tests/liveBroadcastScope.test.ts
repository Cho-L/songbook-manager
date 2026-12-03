import assert from "node:assert/strict";
import test from "node:test";
import { clearLive, LIVE_STORAGE_KEY, publishLive, readLive, subscribeLive } from "../src/utils/liveBroadcast";

test("local OBS state and clears stay scoped to the correct publisher and book", (t) => {
  const events = new EventTarget();
  const items = new Map<string, string>();
  function stub(name: string, value: unknown) {
    const previous = Object.getOwnPropertyDescriptor(globalThis, name);
    Object.defineProperty(globalThis, name, { configurable: true, value });
    t.after(() => {
      if (previous) Object.defineProperty(globalThis, name, previous);
      else Reflect.deleteProperty(globalThis, name);
    });
  }
  stub("BroadcastChannel", undefined);
  stub("window", {
    addEventListener: events.addEventListener.bind(events),
    removeEventListener: events.removeEventListener.bind(events),
    setTimeout: () => 0,
    clearTimeout: () => {},
  });
  stub("localStorage", {
    getItem: (key: string) => items.get(key) ?? null,
    setItem: (key: string, value: string) => items.set(key, value),
    removeItem: (key: string) => items.delete(key),
  });
  const sendStorage = (oldValue: string | null, newValue: string | null) => {
    events.dispatchEvent(Object.assign(new Event("storage"), { key: LIVE_STORAGE_KEY, oldValue, newValue }));
  };

  publishLive({ bookId: "A", mode: "song", lines: ["A"], synced: true, lineIndex: 0, queue: [] });
  const publishedA = items.get(LIVE_STORAGE_KEY)!;
  const otherPublisher = { ...JSON.parse(publishedA), sid: "publisher-B" };
  otherPublisher.state.bookId = "B";
  const publishedB = JSON.stringify(otherPublisher);
  items.set(LIVE_STORAGE_KEY, publishedB);
  clearLive();
  assert.equal(items.get(LIVE_STORAGE_KEY), publishedB);
  assert.equal(readLive(Date.now(), "A"), null);
  assert.equal(readLive(Date.now(), "B")?.bookId, "B");

  const scoped: (string | null)[] = [];
  const legacy: (string | null)[] = [];
  const offScoped = subscribeLive((state) => scoped.push(state?.bookId ?? null), undefined, "B");
  const offLegacy = subscribeLive((state) => legacy.push(state?.bookId ?? null));
  sendStorage(null, publishedB);
  sendStorage(publishedB, publishedA);
  sendStorage(publishedA, null);
  assert.deepEqual(scoped, ["B"]);
  assert.deepEqual(legacy, ["B", "A", null]);
  sendStorage(publishedB, null);
  assert.deepEqual(scoped, ["B", null]);
  offScoped();
  offLegacy();

  publishLive({ bookId: "A", mode: "song", lines: [], synced: false, lineIndex: -1, queue: [] });
  clearLive();
  assert.equal(items.has(LIVE_STORAGE_KEY), false);
});
