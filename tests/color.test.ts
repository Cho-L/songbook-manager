import assert from "node:assert/strict";
import test from "node:test";
import { getChromeCssVars, hasLowTextContrast } from "../src/utils/color";

test("preview contrast compares valid colors in either order", () => {
  assert.equal(hasLowTextContrast("#fff", "#FFF"), true);
  assert.equal(hasLowTextContrast("14161f", "#1c1f28"), true);
  assert.equal(hasLowTextContrast("#000", "#808080"), false);
  assert.equal(hasLowTextContrast("#808080", "fff"), true);
  assert.equal(hasLowTextContrast("#000000", "#ffffff"), false);
  assert.equal(hasLowTextContrast("transparent", "#fff"), false);
  assert.equal(hasLowTextContrast("", "#fff"), false);
});

test("노래책 보조 텍스트는 밝은 색과 중간 명도의 배경, 입력 표면에서도 대비를 유지한다", () => {
  for (const background of ["#14161f", "#fffaf0", "#b7a9c9", "#747474", "#777777", "#808080"]) {
    const chrome = getChromeCssVars(background);
    const muted = chrome["--book-chrome-muted"];
    const [red, green, blue, opacity] = chrome["--book-chrome-surface"].slice(5, -1).split(",").map(Number);
    const blendedSurface = `#${[red, green, blue].map((channel, index) => {
      const base = parseInt(background.slice(1 + index * 2, 3 + index * 2), 16);
      return Math.round(base * (1 - opacity) + channel * opacity).toString(16).padStart(2, "0");
    }).join("")}`;
    assert.equal(hasLowTextContrast(muted, background), false, background);
    assert.equal(hasLowTextContrast(muted, blendedSurface), false, blendedSurface);
  }
  assert.equal(getChromeCssVars("#b7a9c9")["--book-chrome-scheme"], "light");
  assert.equal(getChromeCssVars("#14161f")["--book-chrome-scheme"], "dark");
});
