import test from "node:test";
import assert from "node:assert/strict";
import { speakAsMax, stopMaxSpeech, isMaxSpeechBusy } from "../src/services/maxSpeech";

test("speech ownership, empty audio and partial-stream failure regressions", async t => {
  let browserCalls=0;
  let frozen = false;
  class FakeContext {
    state="running"; destination={};
    get currentTime(){return frozen ? 0 : performance.now()/1000;}
    async resume(){} async suspend(){}
    createGain(){return {gain:{value:1},connect(){},disconnect(){}};}
    createBuffer(_channels:number,length:number,rate:number){return {duration:length/rate,copyToChannel(){}};}
    createBufferSource(){return {buffer:null,connect(){},disconnect(){},start(){},stop(){},onended:null};}
  }
  t.mock.method(globalThis,"fetch",async()=>new Response());
  const originalWindow=(globalThis as any).window, originalContext=(globalThis as any).AudioContext, originalUtterance=(globalThis as any).SpeechSynthesisUtterance;
  (globalThis as any).window={setTimeout,clearTimeout,dispatchEvent(){},speechSynthesis:{cancel(){},speak(){browserCalls++;}}};
  (globalThis as any).AudioContext=FakeContext;
  (globalThis as any).SpeechSynthesisUtterance=class { constructor(public text:string){} };
  t.after(()=>{stopMaxSpeech(); (globalThis as any).window=originalWindow;(globalThis as any).AudioContext=originalContext;(globalThis as any).SpeechSynthesisUtterance=originalUtterance;});

  await t.test("empty stream is not successful playback",async()=>{
    t.mock.method(globalThis,"fetch",async()=>new Response(new Uint8Array()));
    const result=await speakAsMax("empty"); assert.equal(result.ok,false); assert.match(result.error||"",/no playable audio/);
  });
  await t.test("stalled audio clock releases speech ownership", async () => {
    frozen = true;
    let clock = 0;
    const mocked = t.mock.method(performance, "now", () => clock += 3000);
    t.mock.method(globalThis, "fetch", async input => String(input).includes("disarm") ? new Response() : new Response(new Uint8Array(480)));
    try {
      const result = await speakAsMax("stalled audio");
      assert.equal(result.ok, false);
      assert.match(result.error || "", /stopped progressing/);
      assert.equal(isMaxSpeechBusy(), false);
    } finally { mocked.mock.restore(); frozen = false; }
  });
  await t.test("partial PCM failure cannot start a second voice",async()=>{
    t.mock.method(globalThis,"fetch",async(input)=>{
      if(String(input).includes("disarm"))return new Response();
      let step=0;
      return new Response(new ReadableStream({pull(controller){if(step++===0)controller.enqueue(new Uint8Array(480));else controller.error(new Error("broken stream"));}}));
    });
    const result=await speakAsMax("partial",{config:{ttsEmergencyFallback:"browser"} as any});
    assert.equal(result.ok,false);assert.match(result.error||"",/not replayed/);assert.equal(browserCalls,0);
  });
  await t.test("late cancelled request cannot clear the new request controller",async()=>{
    let releaseOld!:()=>void; let disarmCalls=0; let newSignal:AbortSignal|undefined;
    let signalReady!:()=>void; const ready=new Promise<void>(r=>{signalReady=r;});
    t.mock.method(globalThis,"fetch",async(input,init)=>{
      if(String(input).includes("disarm")){if(++disarmCalls===1)await new Promise<void>(r=>{releaseOld=r;});return new Response();}
      newSignal=init?.signal as AbortSignal;signalReady();
      return new Promise<Response>((_resolve,reject)=>newSignal!.addEventListener("abort",()=>reject(new DOMException("Interrupted","AbortError")),{once:true}));
    });
    const old=speakAsMax("old"); const current=speakAsMax("new");
    await ready;releaseOld();assert.equal((await old).ok,false);assert.equal(isMaxSpeechBusy(),true);
    stopMaxSpeech();assert.equal(newSignal?.aborted,true);assert.equal((await current).ok,false);
  });
  await t.test("browser cancellation settles even when the browser never fires onend",async()=>{
    t.mock.method(globalThis,"fetch",async(input)=>String(input).includes("disarm")?new Response():new Response(JSON.stringify({error:"unavailable"}),{status:503}));
    const task=speakAsMax("fallback",{config:{ttsEmergencyFallback:"browser"} as any});
    while(!browserCalls)await new Promise(r=>setTimeout(r,1));
    stopMaxSpeech();assert.equal((await task).ok,false);
  });
});
