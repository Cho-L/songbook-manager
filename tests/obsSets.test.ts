import { signatureLooks, signatureFor, coverImage } from "../src/utils/signatureLooks.ts";
import { brandKit } from "../src/utils/brandKit.ts";
import { DEFAULT_BOOK_DESIGN, STAGE_THEMES } from "../src/types/bookDesign.ts";
import { hasLowTextContrast } from "../src/utils/color.ts";
import test from "node:test";
import assert from "node:assert/strict";
import { defaultStudioConfig } from "../src/utils/overlayStudio.ts";
import { brandSet, keepBroadcastOptions, looks, parseSet, setKey, storedSet, styleSet } from "../src/utils/obsSets.ts";
import { encodeTracks, presetTracks } from "../src/utils/lyricTracks.ts";

function baseline() {
  return { song: defaultStudioConfig("song"), lyrics: defaultStudioConfig("lyrics"), queue: defaultStudioConfig("queue") };
}

test("방송 디자인은 기존 가사 순서와 화면 크기, 신청자 숨김을 유지한다", () => {
  const base = baseline();
  base.lyrics.overlay.lyricsTracks = encodeTracks(presetTracks("triple"));
  base.queue.queue.req = false;
  base.song.overlay.showRequester = false;
  base.song.box.w = 1460;
  for (const look of looks) {
    const next = styleSet(base, look);
    assert.equal(next.song.overlay.accent, look.accent);
    assert.equal(next.lyrics.overlay.lyricsTracks, base.lyrics.overlay.lyricsTracks);
    assert.equal(next.queue.queue.ac, "#" + look.accent);
    assert.equal(next.song.box.w, 1460);
    assert.equal(next.queue.queue.req, false);
    assert.equal(next.song.overlay.showRequester, false);
    assert.deepEqual(storedSet(parseSet(storedSet(next))!), storedSet(next));
  }
  assert.equal(base.queue.box.borderW, 0);
});

test("이전 프리셋이 신청자를 공개하거나 대기 및 종료 문구를 바꾸지 않는다", () => {
  const live = baseline();
  live.song.overlay.showRequester = false;
  live.queue.queue.req = false;
  live.song.overlay.idleText = "잠시 후";
  live.lyrics.overlay.endText = "다음 방송에서";
  const next = keepBroadcastOptions(baseline(), live);
  assert.equal(next.song.overlay.showRequester, false);
  assert.equal(next.queue.queue.req, false);
  assert.equal(next.song.overlay.idleText, "잠시 후");
  assert.equal(next.lyrics.overlay.endText, "다음 방송에서");
});

test("저장 형식은 노래책마다 분리되고 누락된 종류와 임의 키를 거른다", () => {
  assert.notEqual(setKey("a"), setKey("b"));
  assert.equal(parseSet({ ...baseline(), queue: null }), null);
  const input = { ...baseline(), liveKey: "fake-key" };
  Object.assign(input.song.overlay, { secret: "fake-key" });
  input.queue.box.w = 99999;
  const result = parseSet(input)!;
  assert.equal(result.queue.box.w, 3840);
  assert.ok(!JSON.stringify(storedSet(result)).includes("fake-key"));
});

test("노래책 디자인은 프리뷰에서만 변경하고 방송 옵션을 보존한다", () => {
  const base = baseline();
  base.lyrics.overlay.lyricsTracks = encodeTracks(presetTracks("triple"));
  base.lyrics.overlay.animation = false;
  base.queue.queue.req = false;
  base.song.overlay.showRequester = false;
  base.song.box.w = 1300;
  const before = JSON.stringify(base);
  for (const { look } of STAGE_THEMES) {
    const kit = brandKit({...DEFAULT_BOOK_DESIGN,...look});
    const next = keepBroadcastOptions(brandSet(base,kit),base);
    assert.equal(next.queue.queue.req,false);
    assert.equal(next.song.overlay.showRequester,false);
    assert.equal(next.song.box.w,1300);
    assert.equal(next.lyrics.overlay.lyricsTracks,base.lyrics.overlay.lyricsTracks);
    assert.equal(next.lyrics.overlay.animation,false);
    assert.equal(next.lyrics.overlay.fontFamily,kit.font);
    assert.equal(next.song.overlay.accent,kit.accent.slice(1));
    assert.equal(next.queue.queue.ac,kit.accent);
    assert.equal(next.song.overlay.opacity,100);
    assert.equal(hasLowTextContrast(kit.cardAccent,"#101320"),false);
    assert.equal(hasLowTextContrast(kit.text,kit.bg),false);
    assert.equal(hasLowTextContrast(kit.accent,kit.bg),false);
  }
  assert.equal(JSON.stringify(base),before);
});

test("잘못된 로고와 낮은 대비를 걸러내고 카드 제목을 제한한다", () => {
  const kit = brandKit({...DEFAULT_BOOK_DESIGN,backgroundColor:"#ffffff",textColor:"#eeeeee",
    title:"별".repeat(40),accentColor:"#ffffff",brand:{picks:[],links:{},avatar:"https://example.org/test"}});
  assert.equal(kit.text,"#000000");
  assert.equal(kit.accent,"#000000");
  assert.equal(kit.title.length,30);
  assert.equal(kit.theme,undefined);
  assert.equal(kit.avatar,undefined);
});

test("signature looks preserve public identity and only carry the matching stage decoration", () => {
  for (const item of signatureLooks) {
    const brand = { picks:["a"],links:{},banner:"custom" };
    const design = { ...DEFAULT_BOOK_DESIGN, brand, ...item.look };
    assert.equal(signatureFor(design),item);
    assert.equal(signatureFor({...design,accentColor:"#bbbbbb"}),undefined);
    assert.equal(coverImage(brand.banner, item.look.backdrop),"custom");
    assert.equal(coverImage(undefined,item.look.backdrop),"/stage/"+item.look.backdrop+".svg");
    assert.equal(hasLowTextContrast(design.textColor,design.backgroundColor), false);
    assert.equal(hasLowTextContrast(design.accentColor,design.backgroundColor), false);
    const base = baseline();
    base.queue.queue.req = false;
    base.song.overlay.showRequester = false;
    const next = keepBroadcastOptions(brandSet(base,brandKit(design)),base);
    assert.equal(next.queue.queue.req,false);
    assert.equal(next.song.overlay.showRequester,false);
    for(const kind of ["queue","song","lyrics"] as const) {
      assert.equal(next[kind].box.finish,item.finish);
      assert.equal(base[kind].box.finish,undefined);
    }
  }
});

test("custom books keep the current OBS decoration", () => {
  const base=baseline();
  base.song.box.finish="pulse";
  assert.equal(brandSet(base,brandKit(DEFAULT_BOOK_DESIGN)).song.box.finish,"pulse");
  assert.equal(coverImage(undefined,undefined),undefined);
});
