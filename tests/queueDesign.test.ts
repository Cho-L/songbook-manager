import assert from "node:assert/strict";
import test from "node:test";
import { cleanBrand } from "../src/utils/bookBrand";
import { cleanQueueDesign, queuePalette } from "../src/utils/queueDesign";
import { DEFAULT_BOOK_DESIGN, STAGE_THEMES } from "../src/types/bookDesign";
import { hasLowTextContrast } from "../src/utils/color";

test("queue preferences round trip without dropping existing profile fields", () => {
  const profile = { picks:["first"], links:{youtube:"https://www.youtube.com/@test"} };
  assert.deepEqual(cleanBrand(profile),profile);
  const queue = cleanQueueDesign({theme:"tokyo", layout:"cards", avatar:true, artist:false, accent:"#febaca"});
  assert.deepEqual(cleanBrand({...profile,queue}),{...profile,queue});
});

test("queue options reject arbitrary styling, image URLs and requester fields", () => {
  const queue = cleanQueueDesign({theme:"url(https://example.org)", layout:"<b>", avatar:"url", artist:0,
    motion:"true", accent:"var(--test)", requester:true, name:"private"});
  assert.deepEqual(queue,cleanQueueDesign());
});

test("queue emphasis remains readable for every theme and a matching accent", () => {
  for (const {look} of STAGE_THEMES) {
    const palette = queuePalette({...DEFAULT_BOOK_DESIGN,...look},cleanQueueDesign({accent:look.backgroundColor}));
    assert.equal(hasLowTextContrast(palette["--queue-highlight"],look.backgroundColor),false);
  }
});
