import test from "node:test";
import assert from "node:assert/strict";
import { adminOverlayConfigs } from "../src/services/overlayConfigRepository.ts";
import { defaultStudioConfig, toStoredConfig } from "../src/utils/overlayStudio.ts";

test("local-only studio saves must actually persist and report quota failures", async t => {
  const original = Object.getOwnPropertyDescriptor(globalThis, "localStorage");
  t.after(() => {
    if (original) Object.defineProperty(globalThis, "localStorage", original);
    else Reflect.deleteProperty(globalThis, "localStorage");
  });
  const values = new Map<string, string>();
  let full = false;
  Object.defineProperty(globalThis, "localStorage", { configurable: true, value: {
    getItem: (key: string) => values.get(key) ?? null,
    setItem(key: string, value: string) {
      if (full) throw new Error("quota");
      values.set(key, value);
    },
  } });
  const config = defaultStudioConfig("lyrics");
  const result = await adminOverlayConfigs.save("demo", "lyrics", config);
  assert.equal(result.source, "local");
  full = true;
  await assert.rejects(adminOverlayConfigs.save("demo", "lyrics", {
    ...config, box: { ...config.box, w: 777 },
  }), /저장할 수 없어요/);
  const loaded = await adminOverlayConfigs.load("demo", "lyrics");
  assert.ok(loaded.config);
  assert.deepEqual(toStoredConfig(loaded.config), toStoredConfig(config));
});
