import test from "node:test";
import assert from "node:assert/strict";
import { drawIndex, landingAngle, wheelSongs } from "../src/utils/requestWheel";
const a = { songId:"a", status:"approved" as const, title:"첫눈", artist:"가수", requesterName:"private" };

test("wheel admits each waiting song once and strips identity",()=>{
  const rows = [a,a,{...a,songId:"b"},{...a,songId:"c"},{...a,songId:"b",status:"playing" as const}];
  assert.deepEqual(wheelSongs(rows,["c"]),[{key:"a",title:a.title,artist:a.artist}]);
  assert.equal(wheelSongs(rows,[]).length,2);
  assert.equal(wheelSongs([{...a,songId:null},{...a,songId:null}],[]).length,1);
  assert.equal(wheelSongs([],[]).length,0);
});
test("draw retries the uneven tail and rejects an empty wheel",()=>{
  assert.throws(()=>drawIndex(0),RangeError);
  assert.equal(drawIndex(1),0);
  const samples = [4294967295,5];
  assert.equal(drawIndex(3,()=>samples.shift()!),2);
});
test("every segment lands centered under the top marker",()=>{
  for(let n=1;n<=100;n++) for(let i=0;i<n;i++){
    assert.ok(Math.abs(landingAngle(i,n)+(i+.5)*360/n-1800)<1e-8);
  }
});
