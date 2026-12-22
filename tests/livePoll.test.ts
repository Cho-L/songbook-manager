import test from "node:test";
import assert from "node:assert/strict";
import { handleLivePoll } from "../src/server/livePollHandler";
const site = "https://example.test";
const book = "aaaaaaaa-0000-4000-8000-000000000000";
const id = "bbbbbbbb-0000-4000-8000-000000000000";
const token = "cccccccc-0000-4000-8000-000000000000";
const env = { SUPABASE_URL:"https://fixture.invalid", SUPABASE_SERVICE_ROLE_KEY:"fixture" };
function post(data:unknown,origin=site) {
  return new Request(site+"/api/live-poll?book="+book,{method:"POST",headers:{"Content-Type":"application/json",Origin:origin,"CF-Connecting-IP":"192.0.2.9"},body:JSON.stringify(data)});
}
test("poll rejects invalid bodies and cross-site votes before database access",async()=>{
  const fetcher = async()=>{throw new Error("unexpected");};
  for(const input of [{id,token,choice:0},{id,token,choice:6},{id,token,choice:1.5},{id,choice:1},null,"x".repeat(3000)]) {
    assert.equal((await handleLivePoll(post(input),env,fetcher)).status,400);
  }
  assert.equal((await handleLivePoll(post({id,token,choice:2},"https://other.invalid"),env,fetcher)).status,403);
});
test("vote identifiers are round-specific and raw IP, browser token and chat are omitted",async()=>{
  const sent:Record<string,string>[]=[];
  const fetcher:typeof fetch=async(url,init)=>{
    assert.equal(String(url),"https://fixture.invalid/rest/v1/rpc/live_poll");
    sent.push(JSON.parse(String(init?.body)));
    return Response.json({result:"accepted"});
  };
  for(const round of [id,id.toUpperCase(),book]) {
    const response=await handleLivePoll(post({id:round,choice:1,token,name:"private"}),env,fetcher);
    assert.equal(response.status,200);
    assert.equal(response.headers.get("Cache-Control"),"no-store");
  }
  assert.equal(sent[0].p_voter,sent[1].p_voter);
  assert.notEqual(sent[0].p_voter,sent[2].p_voter);
  assert.notEqual(sent[0].p_network,sent[2].p_network);
  assert.match(sent[0].p_voter,/^[a-f0-9]{64}$/);
  for(const value of [token,"private","192.0.2.9"])assert(!JSON.stringify(sent).includes(value));
});
