import test from "node:test";
import assert from "node:assert/strict";
import { authErrorMessage, readRecoveryLink, RESET_PATH } from "../src/utils/authRecovery.ts";

test("recovery links are recognised on any page the auth server falls back to",()=>{
  for (const path of [RESET_PATH,"/"]) assert.equal(readRecoveryLink("#access_token=fake&type=recovery",path),"ready");
});
test("signup confirmation, plain visits and incomplete links never open the new password form",()=>{
  for (const hash of ["","#","#access_token=fake&type=signup","#type=recovery"]) assert.equal(readRecoveryLink(hash,RESET_PATH),"none");
});
test("expired links are reported only on the reset page",()=>{
  const hash="#error=access_denied&error_code=otp_expired";
  assert.equal(readRecoveryLink(hash,RESET_PATH),"expired");
  assert.equal(readRecoveryLink(hash,"/"),"none");
});
test("known auth errors are Korean and unknown ones keep their message",()=>{
  assert.match(authErrorMessage(Object.assign(new Error("Invalid login credentials"),{code:"invalid_credentials"})),/맞지 않아요/);
  assert.equal(authErrorMessage(new Error("network down")),"network down");
  assert.equal(authErrorMessage(Object.assign(new Error("odd"),{code:"toString"})),"odd");
  assert.match(authErrorMessage(null),/요청에 실패/);
});
