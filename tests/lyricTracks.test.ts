import { test } from "node:test";
import assert from "node:assert/strict";
import { applyPronToRaw, editTranslations, parseLyrics, translationRows } from "../src/utils/lyrics";
import { buildLiveLyrics } from "../src/utils/liveBroadcast";
import { captionRows, decodeTracks, encodeTracks, presetTracks } from "../src/utils/lyricTracks";
import { parseOverlaySettings, sanitizeOverlaySettings, serializeOverlaySettings } from "../src/types/overlay";
import { buildPortableUrl, defaultStudioConfig, sanitizeStudioConfig, toStoredConfig } from "../src/utils/overlayStudio";

test("translations keep the timestamp spelling, spacing, pronunciation and empty lines", () => {
  const raw = "[00:01.2] 夜\r\n{발음} 요루\r\n{번역} 밤\r\n\r\n[00:05] 朝";
  const changed = editTranslations(raw, new Map([[0,"밤 하늘 "],[2,"아침"]]));
  assert.equal(changed, raw.replace("밤","밤 하늘 ")+"\r\n{번역} 아침");
  assert.deepEqual(translationRows(changed).map(r=>r.value),["밤 하늘 ","아침"]);
  assert.equal(editTranslations(changed, new Map([[0,"밤"],[2,""]])),raw);
  assert.equal(parseLyrics(applyPronToRaw(changed, ["요루"]))[2].trans, "아침");
});

test("live tracks align only to timed lines, including after a seek or offset", () => {
  const raw = "머리말\n{번역} 제외\n[00:01] 夜\n{발음} 요루\n[00:04] 朝\n{번역} 아침";
  const live = buildLiveLyrics(parseLyrics(raw), 2, 0.5);
  assert.deepEqual(live.times,[1.5,4.5]);
  assert.deepEqual(live.trans,["","아침"]);
  assert.deepEqual(live.pron,["요루",""]);
  assert.equal(live.lineIndex,1);
  assert.equal(buildLiveLyrics(parseLyrics("[00:01] 밤"), 0).trans, undefined);
});

test("only enabled tracks render, missing or malformed arrays leave no gap", () => {
  const live = {lines:["夜"],pron:["요루"],trans:["밤"]};
  const rows = presetTracks("triple");
  assert.deepEqual(captionRows(rows,live,0).map(r=>r.text),["밤","요루","夜"]);
  assert.deepEqual(captionRows(rows,{...live,trans:["밤","다른 줄"]},0).map(r=>r.text),["요루","夜"]);
  assert.deepEqual(captionRows(rows,live,-1),[]);
  assert.deepEqual(captionRows(presetTracks("trans"),{lines:["夜"]},0),[]);
  assert.deepEqual(captionRows(presetTracks("equal"),live,0).map(r=>r.size),[100,100]);
});

test("portable and saved settings retain custom order, sizes and colors", () => {
  const rows = presetTracks("triple").reverse();
  rows[0].color = "23ab89";
  rows[1].size = 135;
  rows[2].visible = false;
  const cfg = defaultStudioConfig("lyrics");
  cfg.overlay.lyricsTracks = encodeTracks(rows);
  assert.equal(new URL(buildPortableUrl("https://example.invalid", cfg, "a")).searchParams.get("fx"), "1");
  const parsed = parseOverlaySettings(new URLSearchParams(serializeOverlaySettings(cfg.overlay)));
  assert.deepEqual(decodeTracks(parsed.lyricsTracks),rows);
  assert.equal(sanitizeStudioConfig("lyrics",toStoredConfig(cfg)).overlay.lyricsTracks,parsed.lyricsTracks);
});

test("legacy and invalid configurations use the original renderer", () => {
  const legacy = parseOverlaySettings(new URLSearchParams("lp=on&lpf=1"));
  assert.equal(legacy.lyricsTracks,"");
  assert.equal(legacy.lyricsPronFirst,true);
  assert.equal(new URLSearchParams(serializeOverlaySettings(legacy)).has("ltr"),false);
  const valid=encodeTracks(presetTracks("equal"));
  for (const lyricsTracks of [null,{},valid.replace("pron","original"),valid.replace("100","999"),valid.replaceAll(".1.",".0."),valid+"bad"]) {
    assert.equal(sanitizeOverlaySettings({lyricsTracks}).lyricsTracks,"");
  }
});
