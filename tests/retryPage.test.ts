import assert from "node:assert/strict";
import test from "node:test";
import { retryAssets } from "../src/utils/retryPage";

const entry = "assets/index-a.js";
const route = "src/pages/Guide.tsx";
const chunk = { isDynamicEntry: true, file: "assets/Guide-b.js", css:["assets/Guide-c.css"], imports:["common"] };
const manifest = {
  "index.html": { file: entry },
  [route]: chunk,
  common: {file:"assets/common-a.js", css:["assets/shared-b.css"], imports:[route]},
};

test("route retries collect shared and page styles once, including circular imports", () => {
  assert.deepEqual(retryAssets(manifest,entry,"Guide"), {
    file:chunk.file, styles:["assets/shared-b.css","assets/Guide-c.css"],
  });
});

test("route retries refuse a changed build, missing route or unexpected asset path", () => {
  assert.throws(() => retryAssets(manifest, "assets/index-old.js", "Guide"));
  assert.throws(() => retryAssets(manifest, entry, "Missing"));
  for (const change of [{file:"https://example.org/file.js"},{css:["assets/../file.css"]},{isDynamicEntry:false}]) {
    assert.throws(() => retryAssets({...manifest,[route]:{...chunk,...change}},entry,"Guide"));
  }
});
