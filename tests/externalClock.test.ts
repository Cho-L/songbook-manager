import test from "node:test";
import assert from "node:assert/strict";
import { changeClock, positionAt } from "../src/utils/externalClock.ts";

test("external timing needs an explicit start and catches up without ticks", () => {
  assert.equal(changeClock(null, 1, 5), null);
  const clock = changeClock(null, "toggle", 1500)!;
  assert.equal(positionAt(clock, 61750), 60.25);
  assert.equal(positionAt(clock, 1400), 0);
});

test("pause, adjust and resume keep elapsed time and notify the overlay of seeks", () => {
  const start = changeClock(null, "toggle", 0)!;
  const paused = changeClock(start, "toggle", 2500)!;
  assert.equal(positionAt(paused, 12000), 2.5);
  const advanced = changeClock(paused, 1, 12000)!;
  assert.equal(positionAt(advanced, 15000), 3.5);
  const resumed = changeClock(advanced, "toggle", 15000)!;
  const back = changeClock(resumed, -1, 16500)!;
  assert.equal(back.seek, 2);
  assert.equal(positionAt(back, 17000), 4.5);
});

test("rewind clamps at zero and reset removes the clock", () => {
  const start = changeClock(null, "toggle", 0)!;
  const back = changeClock(start, -1, 250)!;
  assert.equal(positionAt(back, 250), 0);
  assert.equal(changeClock(back, "reset", 999), null);
});
