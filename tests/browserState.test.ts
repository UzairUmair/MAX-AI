import test from "node:test";
import assert from "node:assert/strict";
import { GeminiService, type AppPersistentState } from "../src/services/geminiService";
import { INITIAL_MODEL_CONFIG, INITIAL_OPERATOR } from "../src/data/initialData";
test("voice chat deadline covers a stalled JSON body after headers", async t => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const originalWindow = (globalThis as any).window;
  (globalThis as any).window = { setTimeout, clearTimeout, dispatchEvent() {} };
  t.after(() => { (globalThis as any).window = originalWindow; });
  let bodyStarted!: () => void;
  const started = new Promise<void>(resolve => { bodyStarted = resolve; });
  t.mock.method(globalThis, "fetch", async (_input, init) => new Response(new ReadableStream({
    start(controller) {
      init?.signal?.addEventListener("abort", () => controller.error(new DOMException("Aborted", "AbortError")), { once: true });
      bodyStarted();
    },
  })));
  const request = GeminiService.sendChatMessage({ message: "Hello", responseMode: "voice" } as any);
  const rejected = assert.rejects(request, /timed out/);
  await started;
  await Promise.resolve();
  t.mock.timers.tick(18_001);
  await rejected;
});
test("browser storage failure does not block authoritative server state",async t=>{
  const originalWindow=(globalThis as any).window, originalStorage=Object.getOwnPropertyDescriptor(globalThis,"localStorage");
  (globalThis as any).window={setTimeout,clearTimeout,dispatchEvent(){}};
  Object.defineProperty(globalThis,"localStorage",{configurable:true,value:{getItem:()=>null,setItem(){throw new Error("quota");},removeItem(){}}});
  t.after(()=>{(globalThis as any).window=originalWindow;if(originalStorage)Object.defineProperty(globalThis,"localStorage",originalStorage);else delete(globalThis as any).localStorage;});
  const state:AppPersistentState={memories:[],config:INITIAL_MODEL_CONFIG,operator:INITIAL_OPERATOR,tasks:[],devices:[],rules:[],activityLogs:[]};
  const methods:string[]=[];
  t.mock.method(globalThis,"fetch",async(_input,init)=>{methods.push(init?.method||"GET");return Response.json({state});});
  const loaded=await GeminiService.loadServerState(state);assert.equal(loaded.serverSynced,true);
  assert.equal(await GeminiService.saveAppState(state),true);assert.deepEqual(methods,["GET","PUT"]);
  assert.deepEqual(GeminiService.loadMemories([]),[]);
  t.mock.method(globalThis,"fetch",async()=>new Response("unavailable",{status:503}));
  await assert.rejects(GeminiService.clearServerState(),/could not reset/);
});
