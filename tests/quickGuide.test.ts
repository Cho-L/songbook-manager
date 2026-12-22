import test from "node:test";
import assert from "node:assert/strict";
import { categories, findGuides, guides, guideTarget } from "../src/utils/quickGuide.ts";

test("guide searches by feature, alias, visible step and category",()=>{
  assert.equal(findGuides("  ").length,guides.length);
  assert.ok(findGuides("  oBs   발음 ").some(g=>g.id==="captions"));
  assert.ok(findGuides("숲").some(g=>g.id==="connect"));
  assert.ok(findGuides("결산카드").some(g=>g.id==="report"));
  assert.deepEqual(findGuides("투표","시청자").map(g=>g.id),["vote"]);
  assert.deepEqual(findGuides("유효하지않은기능"),[]);
  for(const category of categories) assert.ok(findGuides("",category).length);
});
test("viewer shortcuts keep book context while management always uses the signed-in book",()=>{
  assert.equal(new Set(guides.map(g=>g.id)).size,guides.length);
  for (const guide of guides) {
    const guest = guideTarget(guide).to;
    const target = guideTarget(guide,"me","other").to;
    if(guide.id==="demo") {
      assert.equal(guest,"/broadcast-demo");
      assert.equal(target,guest);
    } else if(guide.category==="시청자") {
      assert.equal(guest,"/");
      assert.equal(target,"/books/other/request");
      assert.equal(guideTarget(guide,undefined,"other").to,target);
    } else {
      assert.equal(guest,"/admin/login");
      assert.equal(guideTarget(guide,undefined,"other").to,guest);
      assert.equal(target,"/books/me"+guide.route);
    }
  }
});
