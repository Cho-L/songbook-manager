import assert from "node:assert/strict";
import test from "node:test";
import { defaultStudioConfig, sanitizeBox, OVERLAY_KINDS } from "../src/utils/overlayStudio.ts";
import { keepBroadcastOptions, looks, parseSet, scenes, storedSet, styleSet } from "../src/utils/obsSets.ts";
import { finishStyle } from "../src/utils/studioFinish.ts";
import { encodeTracks, presetTracks } from "../src/utils/lyricTracks.ts";

test("new scene styles survive storage without changing geometry, tracks, motion preference or requester choices",()=>{
  const base = {song:defaultStudioConfig("song"),lyrics:defaultStudioConfig("lyrics"),queue:defaultStudioConfig("queue")};
  base.song.overlay.showRequester = false;
  base.lyrics.overlay.lyricsTracks = encodeTracks(presetTracks("triple"));
  base.lyrics.overlay.animation = false;
  base.queue.queue.req = false;
  base.queue.box.w = 512;
  for (const scene of scenes) {
    const next = keepBroadcastOptions(styleSet(base,scene),base);
    const restored = parseSet(storedSet(next))!;
    for (const kind of OVERLAY_KINDS) {
      assert.equal(restored[kind].box.finish,scene.image);
      for (const key of ["w","h","padding","borderW"] as const)
        assert.equal(restored[kind].box[key],base[kind].box[key]);
      assert.equal(styleSet(restored,looks[0])[kind].box.finish,undefined);
    }
    assert.equal(restored.lyrics.overlay.lyricsTracks,base.lyrics.overlay.lyricsTracks);
    assert.equal(restored.lyrics.overlay.animation,false);
    assert.equal(restored.song.overlay.showRequester,false);
    assert.equal(restored.queue.queue.req,false);
    const style = finishStyle(scene.image,"#"+scene.accent);
    assert.match(String(style.backgroundImage),/gradient/);
    assert.equal(style.padding,undefined);
  }
});
test("legacy and invalid finish fields render unchanged",()=>{
  for(const finish of [undefined,null,"constructor","toString",{},3,"url(unsafe)"]) {
    const box = sanitizeBox({finish},"lyrics");
    assert.deepEqual(box,defaultStudioConfig("lyrics").box);
    assert.deepEqual(finishStyle(box.finish,"#ffffff"),{});
  }
  assert.deepEqual(finishStyle("prism","red"),{});
});
