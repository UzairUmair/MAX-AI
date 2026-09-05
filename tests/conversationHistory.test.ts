import assert from "node:assert/strict";
import test from "node:test";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { ConversationHistoryService, historyQueryOptions, type HistoryTurn } from "../src/server/conversationHistory";
import { NAV_GROUPS, navigationGroup } from "../src/config/navigation";

test("history persists, searches dates/topics, isolates scopes and deletes a turn", (t) => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), "max-history-test-"));
  t.after(() => fs.rmSync(directory, { recursive: true, force: true }));
  const file = path.join(directory, "turns.json");
  const service = new ConversationHistoryService(file);
  const turn: HistoryTurn = { id: "one", scope: "desktop", source: "voice", timestamp: "2026-09-01T10:00:00Z", user: "Firebase authentication", assistant: "Use Firebase Auth", status: "completed" };
  service.record(turn); service.record(turn);
  service.record({ ...turn, id: "private", scope: "whatsapp:unknown" });
  const restored = new ConversationHistoryService(file);
  assert.equal(restored.search({ scope: "desktop", query: "firebase", from: "2026-09-01", to: "2026-09-02" }).total, 1);
  assert.equal(restored.search({ scope: "desktop", query: "weather" }).total, 0);
  assert.equal(restored.search({ scope: "desktop", from: "2026-09-02" }).total, 0);
  assert.equal(restored.recentMessages("desktop").length, 2);
  assert.equal(restored.remove("desktop", "private"), false);
  assert.equal(restored.remove("desktop", "one"), true);
  assert.equal(new ConversationHistoryService(file).search({ scope: "desktop" }).total, 0);
  const backup = JSON.parse(fs.readFileSync(`${file}.bak`, "utf8"));
  assert.equal(backup.some((t: HistoryTurn) => t.scope === "desktop"), false);
  assert.equal(backup.some((t: HistoryTurn) => t.scope === "whatsapp:unknown"), true);
});

test("corrupted history is an error, never silently overwritten", (t) => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), "max-history-test-"));
  t.after(() => fs.rmSync(directory, { recursive: true, force: true }));
  const file = path.join(directory, "turns.json");
  fs.writeFileSync(file, "invalid json");
  const service = new ConversationHistoryService(file);
  assert.equal(service.isAvailable(), false);
  assert.throws(() => service.search({ scope: "desktop" }), /HISTORY_SERVICE_ERROR/);
  assert.equal(fs.readFileSync(file, "utf8"), "invalid json");
});

test("six navigation groups retain every existing screen and add history", () => {
  assert.equal(NAV_GROUPS.length, 6);
  for (const id of ["hub", "keys", "comms", "memory", "activity", "devices", "screen", "media", "rules", "settings", "history"] as const) assert.ok(navigationGroup(id));
  assert.equal(navigationGroup("keys").label, "Settings");
});

test("natural history dates use Karachi's calendar and preserve topic filters", () => {
  const now = new Date("2026-09-01T21:00:00Z"); // Sept 2 in Karachi
  assert.equal(historyQueryOptions("kal humne kya baat ki thi", now)?.calendarFrom, "2026-09-01");
  assert.equal(historyQueryOptions("two days ago what did we discuss about Firebase", now)?.calendarFrom, "2026-08-31");
  assert.equal(historyQueryOptions("two days ago what did we discuss about Firebase", now)?.query, "firebase");
  assert.equal(historyQueryOptions("last week what did we discuss", now)?.calendarFrom, "2026-08-26");
  assert.equal(historyQueryOptions("history on 2026-08-20", now)?.calendarFrom, "2026-08-20");
  assert.equal(historyQueryOptions("kal ka weather batao", now), null);
  assert.equal(historyQueryOptions("Firebase Authentication code", now), null);
  assert.equal(historyQueryOptions("kal humne kya baat ki thi",now,"broken/timezone")?.calendarFrom,"2026-09-01");
});

test("pending and failed recent turns cannot hide completed conversation context",t=>{
  const directory=fs.mkdtempSync(path.join(os.tmpdir(),"max-context-test-"));t.after(()=>fs.rmSync(directory,{recursive:true,force:true}));
  const service=new ConversationHistoryService(path.join(directory,"history.json"));
  service.record({id:"complete",scope:"desktop",source:"voice",timestamp:"2026-09-01T10:00:00Z",user:"Question",assistant:"Answer",status:"completed"});
  for(let i=0;i<5;i++)service.record({id:`pending-${i}`,scope:"desktop",source:"voice",timestamp:"2026-09-02T10:00:00Z",user:"Pending",assistant:"",status:"pending"});
  assert.deepEqual(service.recentMessages("desktop",1).map(m=>m.content),["Question","Answer"]);
});

test("pending history survives restart and completion retains one conversation", t => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), "max-history-test-")); t.after(() => fs.rmSync(directory, {recursive:true,force:true}));
  const file = path.join(directory,"turns.json"); const service = new ConversationHistoryService(file);
  service.record({ id:"one",scope:"desktop",source:"voice",timestamp:"2026-09-03T10:00:00Z",user:"hello",assistant:"pending",status:"pending" });
  assert.equal(new ConversationHistoryService(file).search({scope:"desktop"}).turns[0].status,"pending");
  service.complete("desktop","one",{assistant:"Hello",status:"completed"});
  service.record({id:"two",scope:"desktop",source:"text",timestamp:"2026-09-03T10:01:00Z",user:"follow up",assistant:"answer",status:"completed"});
  assert.equal(service.search({scope:"desktop",source:"voice"}).total,1);
  assert.equal(service.search({scope:"desktop"}).turns[0].conversationId,"one");
  assert.equal(service.removeRange("desktop",{conversationId:"one"}),2);
  assert.deepEqual(JSON.parse(fs.readFileSync(`${file}.bak`, "utf8")), []);
});

test("extended calendar queries isolate dates from topics", () => {
  const now = new Date("2026-09-03T10:00:00Z");
  assert.equal(historyQueryOptions("3 din pehle Firebase pe kya baat ki thi",now)?.calendarFrom,"2026-08-31");
  assert.equal(historyQueryOptions("3 din pehle Firebase pe kya baat ki thi",now)?.query,"firebase");
  assert.equal(historyQueryOptions("last month what did we discuss",now)?.calendarFrom,"2026-08-01");
  assert.equal(historyQueryOptions("25 August ko kya baat hui thi",now)?.calendarFrom,"2026-08-25");
  assert.equal(historyQueryOptions("کل ہم نے کیا بات کی تھی",now)?.calendarFrom,"2026-09-02");
});

test("10,000 archived turns use cached search text and preserve isolation", t => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(),"max-history-scale-")); t.after(() => fs.rmSync(directory,{recursive:true,force:true}));
  const file = path.join(directory,"turns.json");
  fs.writeFileSync(file,JSON.stringify(Array.from({length:10000},(_,i)=>({id:String(i),scope:i%2?"desktop":"private",source:"text",timestamp:"2026-09-01T10:00:00Z",user:`topic ${i}`,assistant:"answer",status:"completed"}))));
  const service = new ConversationHistoryService(file); const started = performance.now();
  assert.equal(service.search({scope:"desktop",query:"topic 9999"}).total,1);
  assert.equal(service.search({scope:"desktop"}).turns.length,30);
  assert.ok(performance.now()-started < 2000);
});
