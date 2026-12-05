import { test } from "node:test";
import assert from "node:assert/strict";
import {
  broadcastPrepPreferencesKey,
  readBroadcastPrepPreferences,
  rememberBroadcastPrepRehearsal,
  removeRehearsalFollowUp,
  REHEARSAL_NOTE_MAX,
  saveRehearsalFollowUp,
} from "../src/utils/broadcastPrepPreferences";
import { defaultStudioConfig, toStoredConfig } from "../src/utils/overlayStudio";

test("리허설 메모는 노래책과 곡별로 저장되고 기존 디자인과 최근 사용을 유지한다", (context) => {
  const originalStorage = Object.getOwnPropertyDescriptor(globalThis, "localStorage");
  const storage = new Map<string, string>();
  Object.defineProperty(globalThis, "localStorage", {
    configurable: true,
    value: {
      getItem: (key: string) => storage.get(key) ?? null,
      setItem: (key: string, value: string) => storage.set(key, value),
    },
  });
  context.after(() => {
    if (originalStorage) Object.defineProperty(globalThis, "localStorage", originalStorage);
    else Reflect.deleteProperty(globalThis, "localStorage");
  });

  storage.set(broadcastPrepPreferencesKey("first-book"), JSON.stringify({
    presets: [{ id: "weekend", name: "주말", config: toStoredConfig(defaultStudioConfig("lyrics")) }],
    recent: [{ kind: "playlist", id: "night" }],
  }));
  assert.deepEqual(readBroadcastPrepPreferences("first-book").followUps, []);

  saveRehearsalFollowUp("first-book", "same-id", "  후렴 싱크 확인  ");
  saveRehearsalFollowUp("other-book", "same-id", "");
  rememberBroadcastPrepRehearsal("first-book", { kind: "song", id: "same-id" });
  assert.equal(readBroadcastPrepPreferences("first-book").followUps[0].note, "후렴 싱크 확인");
  assert.deepEqual(readBroadcastPrepPreferences("other-book").followUps, [{ songId: "same-id", note: "" }]);

  const longNote = "가".repeat(REHEARSAL_NOTE_MAX + 10);
  const updated = saveRehearsalFollowUp("first-book", "same-id", longNote);
  assert.deepEqual(updated.followUps, [{ songId: "same-id", note: longNote.slice(0, REHEARSAL_NOTE_MAX) }]);
  removeRehearsalFollowUp("first-book", "same-id");
  const final = readBroadcastPrepPreferences("first-book");
  assert.deepEqual(final.followUps, []);
  assert.equal(final.presets[0].name, "주말");
  assert.deepEqual(final.recent, [{ kind: "song", id: "same-id" }, { kind: "playlist", id: "night" }]);
  assert.equal(readBroadcastPrepPreferences("other-book").followUps.length, 1);
});
