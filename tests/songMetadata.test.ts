import { test } from "node:test";
import assert from "node:assert/strict";
import { handleSongMetadata } from "../src/server/songMetadataHandler";
import { suggestMetadata, lookupPair } from "../src/utils/songMetadata";
import { LocalSongRepository } from "../src/services/songRepository";

const song = { title: "무희", artist: "바운디" };
const recording = { title: "踊り子", artist: "Vaundy", bpm: 123, genres: ["pop"], album: "qa" };
const bookId = "10000000-0000-4000-8000-00000000000a";
const env = { GETSONGBPM_API_KEY: "fixture", SUPABASE_URL: "https://auth.invalid", SUPABASE_SERVICE_ROLE_KEY: "mock" };

test("exact known pair expands local aliases, never namesakes or other versions", () => {
  assert.deepEqual(lookupPair(song), { title: "踊り子", artist: "Vaundy" });
  assert.deepEqual(suggestMetadata(song), { titleAliases: ["踊り子","Odoriko"], artistAliases:["Vaundy"] });
  assert.deepEqual(suggestMetadata({...song,artist:"다른 가수"}, recording), {});
  assert.equal(suggestMetadata({...song,title:"무희 (Live)"}, recording).bpm, undefined);
  assert.deepEqual(suggestMetadata({...song,artist:""}), {});
});
test("preserve user input, require explicit genre selection", () => {
  assert.deepEqual(suggestMetadata({...song, bpm:85, genre:"rock",titleAliases:["a"],artistAliases:["b"]}, recording,"pop"), {});
  assert.equal(suggestMetadata(song, recording).genre, undefined);
  assert.equal(suggestMetadata(song, recording,"pop").genre, "pop");
  assert.equal(suggestMetadata(song, recording,"other").genre, undefined);
  assert.equal(suggestMetadata(song, recording).bpm,123);
});
function request(origin = "https://test.invalid") {
  const body = JSON.stringify({ ...song, bookId });
  return new Request("https://test.invalid/api/song-metadata", { method:"POST", body,
    headers:{ origin, authorization:"Bearer test", "content-length": String(Buffer.byteLength(body)) } });
}
test("worker fails closed without config, for foreign origin or wrong owner", async () => {
  let calls = 0;
  const send = async () => { calls++; return Response.json({id:"other"}); };
  assert.equal((await handleSongMetadata(request(),{},send)).status,503);
  assert.equal((await handleSongMetadata(request("https://other.invalid"),env,send)).status,403);
  assert.equal(calls,0);
  assert.equal((await handleSongMetadata(request(),env,send)).status,403);
  assert.equal(calls,1);
});
test("worker isolates credentials and returns only exact recording candidates", async () => {
  const item = { title:recording.title, tempo:"123", artist:{name:"Vaundy",genres:["pop"]},album:{title:"qa"}, extra:"omit" };
  const response = await handleSongMetadata(request(),env,async (input,init) => {
    const url = new URL(String(input));
    // Cloudflare Workers의 fetch는 redirect: "error"를 지원하지 않는다.
    assert.equal(init?.redirect,"manual");
    if (url.host === "auth.invalid") return Response.json({id:bookId});
    assert.equal(url.host,"api.getsong.co");
    assert.equal(url.searchParams.get("lookup"),"song:踊り子 artist:Vaundy");
    assert.deepEqual(init?.headers,{"X-API-KEY":"fixture"});
    return Response.json({search:[item,{...item,tempo:true},{...item,artist:{name:"another"}},{...item,title:"踊り子 (Live)"},{...item,tempo:125}]});
  });
  assert.deepEqual(await response.json(),{records:[recording,{...recording,bpm:125}]});
});
test("batch writes refuse stale, foreign or populated fields", async () => {
  const data = new Map<string,string>();
  Object.defineProperty(globalThis,"localStorage",{ configurable:true,value:{
    getItem:(key:string)=>data.get(key)??null,setItem:(key:string,value:string)=>data.set(key,value),
  }});
  const repo = new LocalSongRepository();
  const saved = await repo.add({...song,genre:"rock",memo:"keep",tags:[]},bookId);
  assert.equal(await repo.fillMetadata({...saved,updatedAt:"old"},{bpm:99}),false);
  assert.equal(await repo.fillMetadata({...saved,ownerId:"other"},{bpm:99}),false);
  assert.equal(await repo.fillMetadata(saved,{genre:"pop"}),false);
  assert.equal(await repo.fillMetadata(saved,{bpm:99}),true);
  const [updated] = await repo.getByOwner(bookId);
  assert.equal(updated.memo,"keep");
  assert.equal(updated.bpm,99);
  assert.equal(updated.genre,"rock");
});

test("readiness check exposes only the flag and contacts no provider", async () => {
  for (const enabled of [true,false]) {
    const response = await handleSongMetadata(new Request("https://test.invalid/api/song-metadata"),enabled ? env : {},async () => assert.fail());
    assert.deepEqual(await response.json(),{enabled});
  }
});
