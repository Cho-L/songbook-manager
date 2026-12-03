import assert from "node:assert/strict";
import test from "node:test";
import { hasLowTextContrast } from "../src/utils/color";

test("preview contrast compares valid colors in either order", () => {
  assert.equal(hasLowTextContrast("#fff", "#FFF"), true);
  assert.equal(hasLowTextContrast("14161f", "#1c1f28"), true);
  assert.equal(hasLowTextContrast("#000", "#808080"), false);
  assert.equal(hasLowTextContrast("#808080", "fff"), true);
  assert.equal(hasLowTextContrast("#000000", "#ffffff"), false);
  assert.equal(hasLowTextContrast("transparent", "#fff"), false);
  assert.equal(hasLowTextContrast("", "#fff"), false);
});
