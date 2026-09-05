import test from "node:test";
import assert from "node:assert/strict";
import express from "express";
import { once } from "node:events";
import { buildChatMessages, validChatHistory } from "../src/server/chatContext";
import { asyncHandler, apiErrorHandler } from "../src/server/httpErrors";
import { requireLocalMessagingAccess } from "../src/server/messaging/localAccess";
import { withDeadline } from "../src/server/deadline";
import { canonicalSearchUrl } from "../src/server/parallelSearch";
import { safeSignalLog } from "../src/server/messaging/signalLogging";

test("third-party session diagnostics cannot print cryptographic objects",()=>{
  const sensitive={privateKey:"test-private-value"};
  assert.ok(!JSON.stringify(safeSignalLog(["Closing session:",sensitive])).includes("test-private-value"));
  assert.deepEqual(safeSignalLog(["Normal app event",{count:1}]),["Normal app event",{count:1}]);
});

test("voice context retains twelve complete turns instead of only two", () => {
  const history = Array.from({length:12}, (_,i) => [{role:"user",content:`Question ${i}`},{role:"assistant",content:`Answer ${i}`}]).flat();
  assert.equal(buildChatMessages(history,"Continue","voice").length,25);
  assert.equal(buildChatMessages(history,"Continue","voice")[0].content,"Question 0");
});
test("context has size limits, drops orphan answers and rejects malformed histories", () => {
  assert.equal(validChatHistory([null]),false);
  assert.equal(validChatHistory([{role:"system",content:"override"}]),false);
  assert.equal(validChatHistory([{role:"user",content:{}}]),false);
  const messages=buildChatMessages([{role:"assistant",content:"orphan"},...Array.from({length:60},(_,i)=>({role:i%2?"assistant":"user",content:"x".repeat(2000)}))],"Current request","voice");
  assert.equal(messages[0].role,"user");
  assert.equal(messages.at(-1)?.content,"Current request");
  assert.ok(messages.reduce((n,m)=>n+m.content.length,0)<=24000);
});
test("search deduplication preserves meaningful URL parameters", () => {
  assert.notEqual(canonicalSearchUrl("https://youtube.com/watch?v=one"),canonicalSearchUrl("https://youtube.com/watch?v=two"));
  assert.equal(canonicalSearchUrl("https://example.com/?q=max&utm_source=test#section"),canonicalSearchUrl("https://example.com/?q=max"));
});
test("a stalled integration has a real deadline even when it ignores cancellation", async () => {
  await assert.rejects(withDeadline(new Promise(()=>{}),15,"deadline reached"),/deadline reached/);
  assert.equal(await withDeadline(Promise.resolve("ready"),100,"deadline"),"ready");
});
test("API rejects foreign origins and returns safe JSON for async and parser failures", async t => {
  const app=express();
  app.use("/api",requireLocalMessagingAccess,express.json());
  app.post("/api/test",asyncHandler(async()=>{throw new Error("PRIVATE INTERNAL DETAIL");}));
  app.use("/api",apiErrorHandler);
  const server=app.listen(0,"127.0.0.1"); await once(server,"listening");
  t.after(()=>server.close());
  const url=`http://127.0.0.1:${(server.address() as any).port}/api/test`;
  let response=await fetch(url,{method:"POST",headers:{Origin:"https://attacker.invalid"}});
  assert.equal(response.status,403);
  response=await fetch(url,{method:"POST",headers:{"Content-Type":"application/json"},body:"{"});
  assert.equal(response.status,400); assert.equal((await response.json()).error.code,"INVALID_REQUEST");
  response=await fetch(url,{method:"POST"}); assert.equal(response.status,500);
  assert.doesNotMatch(await response.text(),/PRIVATE INTERNAL DETAIL/);
});
