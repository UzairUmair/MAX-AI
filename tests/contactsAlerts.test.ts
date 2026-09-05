import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { ContactService, parseContactCreate, normalizeContactPhone } from "../src/server/contacts";
import { MessageAlertService, safeMessagePreview } from "../src/server/messaging/messageAlerts";
import { WhatsAppCommandRouter } from "../src/server/whatsappCommand";
import { ContactCommandRouter } from "../src/server/contactCommands";
import { parseAppCommand } from "../src/server/appCommands";
const codec = { encrypt: (s: string) => Buffer.from(s).toString("base64"), decrypt: (s: string) => Buffer.from(s, "base64").toString() };
const directory = (t: any) => { const p = fs.mkdtempSync(path.join(os.tmpdir(), "max-contacts-test-")); t.after(() => fs.rmSync(p, { recursive: true, force: true })); return p; };
test("contacts persist, preserve aliases, prevent duplicates and stale updates", t => {
  const file = path.join(directory(t), "contacts.json"); const service = new ContactService(file, codec);
  const ali = service.save({ name: "Ali", phone: "+12025550101", aliases: ["Office Ali"], relationship: "brother" });
  assert.equal(new ContactService(file, codec).resolve("Office Ali")[0].id, ali.id);
  assert.equal(service.resolve("mere bhai")[0].id, ali.id);
  assert.equal(service.resolve("li").length, 0); assert.equal(service.resolve("").length, 0);
  assert.throws(() => service.save({ name: "Other", phone: ali.phone }), /DUPLICATE/);
  assert.throws(() => service.save(ali, "", ali.id, "stale"), /CONFLICT/);
  const changed = service.save({ ...ali, name: "Ali Work" }, "", ali.id, ali.updatedAt);
  assert.throws(() => service.remove(ali.id, ali.updatedAt), /CONFLICT/);
  assert.equal(service.remove(changed.id, changed.updatedAt), true);
  assert.equal(new ContactService(file, codec).list().length, 0);
});
test("contact corruption fails closed, local numbers require selected country", t => {
  const file = path.join(directory(t), "contacts.json"); fs.writeFileSync(file, "broken");
  const service = new ContactService(file, codec); assert.throws(() => service.save({ name: "A", phone: "+12025550101" }), /UNAVAILABLE/);
  assert.equal(fs.readFileSync(file,"utf8"), "broken");
  assert.equal(normalizeContactPhone("03001234567"), null); assert.equal(normalizeContactPhone("03001234567", "PK"), "+923001234567");
  assert.equal(normalizeContactPhone("0012025550101"), "+12025550101");
});
test("voice contact save accepts number first and name first", () => {
  assert.equal(parseContactCreate("Ye +12025550101 ko Subhaan Bhai ke naam se save karo")?.name, "Subhaan Bhai");
  assert.equal(parseContactCreate("Subhaan ka number hai +12025550101 yaad rakhna")?.name, "Subhaan");
  assert.equal(parseContactCreate("save +12025550101 as Subhaan")?.name, "Subhaan");
  assert.equal(parseContactCreate("What is my number"), null);
  assert.equal(parseContactCreate("Subhaan ka number hai +12025550101 save mat karo"), null);
});
test("voice resolution safely repairs observed Subhaan transcript only for one saved match", t => {
  const service = new ContactService(path.join(directory(t), "voice.json"), codec);
  const subhaan = service.save({ name: "Subhaan", aliases: ["Subhan Bhai"], phone: "+12025550101" });
  assert.equal(service.resolveVoice("khlana he")[0]?.id, subhaan.id);
  assert.equal(service.resolveVoice("kholna hai")[0]?.id, subhaan.id);
  assert.equal(service.resolveVoice("unrelated").length, 0);
  assert.deepEqual(service.voiceKeyterms(), ["Subhaan", "Subhan Bhai"]);
  service.save({ name: "Subhan", phone: "+12025550102" });
  assert.equal(service.resolveVoice("khlana he").length, 0, "ambiguous correction must fail closed");
});
test("relationship resolution is generic and fails closed when ambiguous", t => {
  const service = new ContactService(path.join(directory(t), "relationships.json"), codec);
  const brother = service.save({ name: "Subhaan", phone: "+12025550101", relationship: "brother" });
  const sister = service.save({ name: "Ayesha", phone: "+12025550102", relationship: "sister" });
  assert.equal(service.resolveVoice("mere bhai")[0]?.id, brother.id);
  assert.equal(service.resolveVoice("my brother")[0]?.id, brother.id);
  assert.equal(service.resolveVoice("meri behen")[0]?.id, sister.id);
  assert.equal(service.resolveVoice("meri sister")[0]?.id, sister.id);
  assert.equal(service.resolveVoice("mere father").length, 0);
  service.save({ name: "Ahmed", phone: "+12025550103", relationship: "brother" });
  assert.equal(service.resolveVoice("mere bhai").length, 2, "caller must ask which brother; never choose randomly");
});
test("saved aliases route WhatsApp through confirmation; duplicates remain ambiguous", async t => {
  const service = new ContactService(path.join(directory(t), "c.json"), codec);
  service.save({ name: "Subhaan", aliases: ["sbhan"], phone: "+12025550101" });
  const sent: string[] = [];
  const router = new WhatsAppCommandRouter({ isConfigured: () => true, resolveContacts: r => service.resolve(r).map(c => c.phone), sendMessage: async(to) => { sent.push(to); return { ok: true }; } });
  const prepare = await router.route("WhatsApp ph sbhan ko message bhijo kh main phnch gaya hon", []);
  assert.equal(prepare.requiresConfirmation, true); assert.equal(prepare.message, "main phnch gaya hon"); assert.equal(sent.length,0);
  await router.route("han bhij do", []); await router.route("han bhij do", []); assert.deepEqual(sent,["+12025550101"]);
  service.save({ name: "Subhaan", phone: "+12025550102" });
  assert.equal((await router.route("WhatsApp pe Subhaan ko message bhejo ke hello", [])).action, "ambiguous_contact");
});
test("local privacy filtering suppresses codes, credentials and card data", () => {
  for (const text of ["OTP is 123456", "Your password is abc", "آپ کا کوڈ ۱۲۳۴ ہے", "card 4111111111111111", "PIN: 9999", "123456", "1 2 3 4 5 6", "IBAN: GB82 WEST"]) assert.match(safeMessagePreview(text), /Sensitive/);
  assert.equal(safeMessagePreview("Main pohanch gaya hoon"), "Main pohanch gaya hoon");
});

test("contact delete needs its own explicit fresh confirmation, not WhatsApp yes", t => {
  const service = new ContactService(path.join(directory(t),"c.json"),codec);
  service.save({name:"Test Friend",phone:"+12025550101"}); let now=100;
  const router = new ContactCommandRouter(service,()=>now);
  assert.match(router.route("delete contact Test Friend")!.text,/confirm contact delete/);
  assert.equal(router.route("haan bhej do"),null); assert.equal(service.list().length,1);
  now+=121000; assert.equal(router.route("confirm contact delete")!.toolFailed,true);
  router.route("delete contact Test Friend"); router.route("confirm contact delete"); assert.equal(service.list().length,0);
});
test("command centre navigation is explicit, not arbitrary OS window control", () => {
  assert.equal(parseAppCommand("Hey Max command centre band karo"),"close-command-center");
  assert.equal(parseAppCommand("open contact book"),"contacts");
  assert.equal(parseAppCommand("how do I close command center"),null);
});
test("natural message command without WhatsApp still requires confirmation", async () => {
  let calls=0;
  const router=new WhatsAppCommandRouter({isConfigured:()=>true,resolveContacts:()=>["+12025550101"],sendMessage:async()=>{calls++;return {ok:true};}});
  assert.equal((await router.route("Hey Max Subhaan ko message kero ke Mai pohanch gaya hoon",[])).requiresConfirmation,true);
  assert.equal(calls,0);await router.route("haan bhej do",[]);assert.equal(calls,1);
  assert.equal((await router.route("WhatsApp pe Subhaan ko call karo",[])).action,"unsupported_call");assert.equal(calls,1);
});
test("alerts opt in by contact, dedupe across restart, claim once, honor DND", t => {
  const dir = directory(t); const contacts = new ContactService(path.join(dir,"c.json"), codec);
  const c = contacts.save({ name: "Test Friend", phone: "+12025550101", voiceAlerts: true });
  const now = 1800000000000; const file = path.join(dir,"alerts.json");
  const alerts = new MessageAlertService(contacts,file,() => now);
  const event = { id: "one", senderJid: "test", senderNumber: c.phone, timestamp: now, text: "OTP 123456", fromMe: false, isGroup: false, type: "text" as const };
  alerts.receive(event); alerts.receive(event); alerts.receive({ ...event, id: "unknown", senderNumber: "+12025550102" });
  assert.equal(alerts.list().alerts.length,1); assert.ok(!JSON.stringify(alerts.list()).includes("123456"));
  assert.equal(alerts.claim(`${c.phone}:one`)?.voice,true); assert.equal(alerts.claim(`${c.phone}:one`),null);
  const restored = new MessageAlertService(contacts,file,() => now); restored.receive(event); assert.equal(restored.list().alerts.length,1);
  restored.settings(true,true); restored.receive({ ...event,id:"dnd" }); assert.equal(restored.list().alerts.length,1);
  restored.settings(true,false); restored.receive({ ...event,id:"old",timestamp:now-300000 }); assert.equal(restored.list().alerts.length,1);
});

test("incoming call alerts suppress unknown entirely, dedupe saved contacts and respect DND",t=>{
  const dir=directory(t),contacts=new ContactService(path.join(dir,"c.json"),codec);
  const now=1800000000000, alerts=new MessageAlertService(contacts,path.join(dir,"a.json"),()=>now);
  const call={id:"call1",senderNumber:"+12025550101",timestamp:now,video:false,status:"offer",offline:false,isGroup:false};
  alerts.receiveCall(call);alerts.receiveCall({...call,status:"ringing"});
  assert.equal(alerts.list().alerts.length,0);
  contacts.save({name:"Saved Caller",phone:call.senderNumber});
  alerts.receiveCall({...call,id:"saved"}); alerts.receiveCall({...call,id:"saved",status:"ringing"});
  assert.equal(alerts.list().alerts.length,1);assert.equal(alerts.list().alerts[0].sender,"Saved Caller");assert.equal(alerts.list().alerts[0].voice,true);
  alerts.claim(alerts.list().alerts[0].id);assert.equal(alerts.replyRecipient(),undefined);
  alerts.receiveCall({...call,id:"old",offline:true});assert.equal(alerts.list().alerts.length,1);
  alerts.settings(true,true);alerts.receiveCall({...call,id:"dnd"});assert.equal(alerts.list().alerts.length,1);
});

test("new contacts inherit global voice, legacy false and explicit opt-outs stay private", t => {
  const dir = directory(t), contacts = new ContactService(path.join(dir,"c.json"),codec);
  const inherited = contacts.save({name:"Inherit",phone:"+12025550101"});
  const quiet = contacts.save({name:"Quiet",phone:"+12025550102",voiceAlerts:false});
  const now = Date.now(), alerts = new MessageAlertService(contacts,path.join(dir,"a.json"),()=>now);
  const receive = (id: string, phone: string) => alerts.receive({id,senderJid:"unused",senderNumber:phone,timestamp:now,text:"Hello",type:"text",fromMe:false,isGroup:false});
  receive("one",inherited.phone); receive("two",quiet.phone);
  assert.equal(alerts.list().alerts[0].voice,true); assert.equal(alerts.list().alerts[1].voice,false);
  alerts.settings(true,false,false); receive("three",inherited.phone); assert.equal(alerts.list().alerts.at(-1)?.voice,false);
  const restored = new ContactService(path.join(dir,"c.json"),codec);
  assert.equal(restored.byPhone(quiet.phone)?.voiceAlerts,false);
  assert.equal(restored.byPhone(inherited.phone)?.voiceAlerts,null);
});

test("legacy default false migrates to inherit while marked user mute remains disabled", t => {
  const file=path.join(directory(t),"legacy.json"), now=new Date().toISOString();
  const records=[
    {id:"legacy",name:"Legacy",phone:"+12025550101",aliases:[],relationship:"other",notes:"",favorite:false,whatsappEnabled:true,alerts:true,voiceAlerts:false,createdAt:now,updatedAt:now},
    {id:"muted",name:"Muted",phone:"+12025550102",aliases:[],relationship:"other",notes:"",favorite:false,whatsappEnabled:true,alerts:true,voiceAlerts:false,voiceAlertsExplicit:true,createdAt:now,updatedAt:now},
  ];
  fs.writeFileSync(file,JSON.stringify({version:1,data:codec.encrypt(JSON.stringify(records))}));
  const service=new ContactService(file,codec);
  assert.equal(service.byPhone("+12025550101")?.voiceAlerts,null);
  assert.equal(service.byPhone("+12025550102")?.voiceAlerts,false);
});

test("alert diagnostics expose policy outcome without message body or full number", t => {
  const dir=directory(t), contacts=new ContactService(path.join(dir,"c.json"),codec), now=Date.now();
  contacts.save({name:"Saved",phone:"+12025550101"});
  const alerts=new MessageAlertService(contacts,path.join(dir,"a.json"),()=>now);
  const base={id:"one",senderJid:"x",timestamp:now,text:"Private hello",fromMe:false,isGroup:false,type:"text" as const};
  alerts.receive({...base,senderNumber:"+12025550109"});
  const diagnostic=alerts.list().lastEvent!;
  assert.equal(diagnostic.reason,"UNKNOWN_CONTACT");assert.equal(diagnostic.senderMask,"***0109");
  assert.doesNotMatch(JSON.stringify(diagnostic),/Private hello|12025550109/);
});

test("claimed alerts record UI and TTS delivery stages without duplicating delivery", t => {
  const dir=directory(t), contacts=new ContactService(path.join(dir,"c.json"),codec), now=Date.now();
  contacts.save({name:"Mama",phone:"+12025550101"});
  const alerts=new MessageAlertService(contacts,path.join(dir,"a.json"),()=>now);
  alerts.receive({id:"stage-one",senderJid:"x",senderNumber:"+12025550101",timestamp:now,text:"Kab tak aoge?",fromMe:false,isGroup:false,type:"text"});
  const id=alerts.list().alerts[0].id;
  assert.equal(alerts.acknowledge(id,"ui"),false);
  assert.ok(alerts.claim(id));
  assert.equal(alerts.acknowledge(id,"ui"),true);
  assert.equal(alerts.acknowledge(id,"tts-queued"),true);
  assert.equal(alerts.acknowledge(id,"tts-played"),true);
  const delivered=alerts.list().alerts[0];
  assert.equal(delivered.uiDeliveredAt,now);assert.equal(delivered.ttsQueuedAt,now);assert.equal(delivered.ttsPlayedAt,now);
  assert.equal(alerts.claim(id),null);
});

test("sensitive saved-contact messages use a deterministic private spoken notice", t => {
  const dir=directory(t), contacts=new ContactService(path.join(dir,"c.json"),codec), now=Date.now();
  contacts.save({name:"Mama",phone:"+12025550101"});
  const alerts=new MessageAlertService(contacts,path.join(dir,"a.json"),()=>now);
  alerts.receive({id:"secret",senderJid:"x",senderNumber:"+12025550101",timestamp:now,text:"Your OTP is 123456",fromMe:false,isGroup:false,type:"text"});
  const alert=alerts.list().alerts[0];
  assert.doesNotMatch(alert.text,/123456/);assert.doesNotMatch(alert.speech,/123456/);assert.match(alert.speech,/sensitive message/i);
});

test("call commands offer a contact handoff, never claim to place a call",async()=>{
  let sends=0;const router=new WhatsAppCommandRouter({isConfigured:()=>true,resolveContacts:()=>["+12025550101"],sendMessage:async()=>{sends++;return {ok:true};}});
  const result=await router.route("papa ko call karo",[]);
  assert.equal(result.action,"unsupported_call");assert.match(result.reply||"",/https:\/\/wa.me\/12025550101/);assert.equal(result.ok,false);assert.equal(sends,0);
});
