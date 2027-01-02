import test from "node:test";
import assert from "node:assert/strict";
import { chatIntake, soopIntake } from "../src/utils/chatIntake.ts";
import { loadListedCards, requestAction } from "../src/utils/lobbyVisibility.ts";

test("only confirmed global and platform settings permit a live label", () => {
  for (const enabled of [true, false, undefined]) {
    assert.equal(chatIntake(undefined, enabled), "접수 확인 중");
    assert.equal(chatIntake(null, enabled), "확인 필요");
    assert.equal(chatIntake(false, enabled), "전체 접수 꺼짐");
    assert.equal(chatIntake(true, enabled), enabled ? "접수 중" : "채팅 접수 꺼짐");
  }
});

test("unknown intake never prompts an immediate submission", () => {
  assert.equal(requestAction(true), "신청곡 보내기");
  assert.equal(requestAction(false), "대기열 보기");
  assert.equal(requestAction(null), "접수 상태 확인");
  assert.equal(requestAction(undefined), "접수 상태 확인");
});

async function collect(tasks: (() => Promise<string>)[]) {
  const cards: string[] = [];
  const { incomplete } = await loadListedCards(tasks, new AbortController().signal, card => cards.push(card));
  return { cards, incomplete };
}

test("directory keeps successful cards in order and omits failed entries", async () => {
  const result = await collect([async () => "A", async () => { throw new Error("private"); }, async () => "B"]);
  assert.deepEqual(result, { cards: ["A", "B"], incomplete: true });
});

test("an outage is distinct from an empty directory", async () => {
  assert.deepEqual(await collect([]), { cards: [], incomplete: false });
  assert.deepEqual(await collect([async () => { throw new Error(); }]), { cards: [], incomplete: true });
});

test("publish ready cards while a slower book is pending", async () => {
  const cards: string[] = [];
  const slow = Promise.withResolvers<string>();
  const ready = Promise.withResolvers<void>();
  const done = loadListedCards([() => slow.promise, async () => "fast"], new AbortController().signal,
    card => { cards.push(card); ready.resolve(); });
  await ready.promise;
  assert.deepEqual(cards, ["fast"]);
  slow.resolve("late");
  assert.deepEqual(await done, { incomplete: false });
  assert.deepEqual(cards, ["fast", "late"]);
});

test("bound concurrent reads and discard work when leaving the page", async () => {
  const controller = new AbortController();
  const gate = Promise.withResolvers<void>();
  let started = 0;
  const tasks = Array.from({length: 20}, () => async () => { started++; await gate.promise; });
  const done = loadListedCards(tasks, controller.signal, () => assert.fail());
  assert.equal(started, 4);
  controller.abort();
  gate.resolve();
  await done;
  assert.equal(started, 4);
});

test("SOOP connection problems take priority over enabled intake", () => {
  const active = { channelId: "demo", enabled: true };
  assert.equal(soopIntake(true, { ...active, recovering: true, checking: true }), "재연결 중");
  assert.equal(soopIntake(true, { ...active, recovering: true, offline: true }), "오프라인");
  assert.equal(soopIntake(true, { ...active, checking: true }), "연결 확인 중");
  assert.equal(soopIntake(true, active), "접수 중");
  assert.equal(soopIntake(false, active), "전체 접수 꺼짐");
});
