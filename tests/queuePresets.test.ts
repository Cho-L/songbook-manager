import assert from "node:assert/strict";
import test from "node:test";
import { defaultBox, sanitizeQueueSettings } from "../src/utils/overlayStudio";
import { DEFAULT_QUEUE_OVERLAY } from "../src/utils/queueOverlay";
import { queueLayout, queueLayouts, queuePalettes } from "../src/utils/queuePresets";
import { hasLowTextContrast } from "../src/utils/color";

test("queue layout and palette patches preserve hidden requester, visibility and alignment", () => {
  const box = defaultBox("queue");
  const base = { ...DEFAULT_QUEUE_OVERLAY, req:false, head:false, sa:false, sc:false, align:"right" as const };
  for (const layout of queueLayouts) {
    const {patch, tooSmall} = queueLayout(layout,box,base);
    assert.equal(tooSmall,false);
    assert.deepEqual(Object.keys(patch).sort(),["fs","fw","gap","n"]);
    for (const palette of queuePalettes) {
      const edited = sanitizeQueueSettings({...base,...patch,...palette.patch});
      assert.deepEqual(edited,{...base,...patch,...palette.patch});
      assert.equal(edited.req,false);
      assert.equal(hasLowTextContrast(edited.tc,edited.bgc),false);
      assert.equal(hasLowTextContrast(edited.ac,edited.bgc),false);
    }
  }
});

test("layout uses a smaller font for more titles and flags tight frames", () => {
  const box = defaultBox("queue");
  const sizes = queueLayouts.map(l => queueLayout(l,box,DEFAULT_QUEUE_OVERLAY).patch.fs);
  assert.ok(sizes[0] > sizes[1] && sizes[1] > sizes[2]);
  const tiny = queueLayout(queueLayouts[2],{...box,h:60,padding:80},DEFAULT_QUEUE_OVERLAY);
  assert.equal(tiny.tooSmall,true);
  assert.equal(tiny.patch.fs,12);
});
