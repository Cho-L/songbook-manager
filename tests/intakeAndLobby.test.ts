import test from "node:test";
import assert from "node:assert/strict";
import { chatIntake } from "../src/utils/chatIntake.ts";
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

test("directory keeps successful cards in order and omits failed entries", async () => {
  const result = await loadListedCards([Promise.resolve("A"), Promise.reject(new Error("private")), Promise.resolve("B")]);
  assert.deepEqual(result, { cards: ["A", "B"], incomplete: true });
});

test("an outage is distinct from an empty directory", async () => {
  assert.deepEqual(await loadListedCards([]), { cards: [], incomplete: false });
  assert.deepEqual(await loadListedCards([Promise.reject(new Error())]), { cards: [], incomplete: true });
});
