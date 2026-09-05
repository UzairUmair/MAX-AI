import assert from "node:assert/strict";

test("repeat confirmation reads updated receipt without sending twice",async()=>{
  let status="SENT",sends=0;
  const router=new WhatsAppCommandRouter({isConfigured:()=>true,resolveContacts:()=>["+12025550101"],getMessageStatus:()=>status,sendMessage:async()=>{sends++;return {ok:true,messageId:"id"};}});
  await router.route("WhatsApp pe Friend ko message bhejo ke hello",[]);
  await router.route("haan bhej do",[]);status="DELIVERED";
  const reply=await router.route("haan bhej do",[]);assert.match(reply.reply||"",/deliver ho gaya/);assert.equal(sends,1);
});
import test from "node:test";
import { parseWhatsAppSendCommand, resolveWhatsAppContact, whatsappConfirmation, WhatsAppCommandRouter } from "../src/server/whatsappCommand";
import type { MemoryItem } from "../src/types";

test("parses a natural Roman Urdu WhatsApp send command", () => {
  assert.deepEqual(
    parseWhatsAppSendCommand("WhatsApp pe meri Ammi ko message bhejo ke main thori dair se aaunga"),
    { recipient: "Ammi", text: "main thori dair se aaunga" },
  );
});

test("resolves a named WhatsApp contact from Memory Bank", () => {
  const memories = [{ content: "Ammi ka WhatsApp number +92 300 1234567" }] as MemoryItem[];
  assert.equal(resolveWhatsAppContact("meri ami", memories), "+923001234567");
});

test("does not intercept non-WhatsApp messages", () => {
  assert.equal(parseWhatsAppSendCommand("Ammi ko batao main late hoon"), null);
});

test("parses conversational saved-contact message phrasing without saying WhatsApp", () => {
  assert.deepEqual(parseWhatsAppSendCommand("mujhe my second number ph message karna hai kh kya kar rahe ho"), {
    recipient: "second number",
    text: "kya kar rahe ho",
  });
  assert.deepEqual(parseWhatsAppSendCommand("mere second number pe message bhejna hai ke main aa gaya hoon"), {
    recipient: "second number",
    text: "main aa gaya hoon",
  });
});

test("English send commands use the direct command route instead of waiting for an LLM", () => {
  assert.deepEqual(parseWhatsAppSendCommand("send a WhatsApp message to Ali saying I will be late"), { recipient: "Ali", text: "I will be late" });
});

test("contact resolution never chooses substrings or an ambiguous number", async () => {
  assert.equal(resolveWhatsAppContact("Ali", [{ content: "Khalid phone +923001234567" }] as MemoryItem[]), null);
  const memories = [{ content: "Ali phone +923001234567" }, { content: "Ali contact +923111234567" }] as MemoryItem[];
  assert.equal(resolveWhatsAppContact("Ali", memories), null);
  let sends = 0;
  const router = new WhatsAppCommandRouter({ isConfigured: () => true, sendMessage: async () => { sends++; return { ok: true }; } });
  const result = await router.route("WhatsApp pe Ali ko message bhejo ke hello", memories);
  assert.equal(result.action, "ambiguous_contact");
  await router.route("haan bhej do", memories);
  assert.equal(sends, 0);
});

const contact = [{ content: "Subhaan ka WhatsApp number +923001234567" }] as MemoryItem[];
const draftCommand = "WhatsApp pe Subhaan ko message bhejo ke main pohanch gaya hoon";

test("screenshot confirmation and Urdu/Hindi transcript variants dispatch the exact draft", async () => {
  for (const phrase of ["han bhij do", "Haan bhej do.", "haan bhejdo", "han bej do", "jee send kar do", "yes send it", "بھیج دو", "ہاں بھیج دو", "جی بھیج دیں", "ہاں، بھیج دو۔", "हाँ भेज दो", "haan"]) {
    const sent: { to: string; text: string }[] = [];
    const router = new WhatsAppCommandRouter({ isConfigured: () => true, sendMessage: async (to, text) => { sent.push({ to, text }); return { ok: true }; } });
    assert.equal((await router.route(draftCommand, contact)).requiresConfirmation, true);
    assert.equal(sent.length, 0);
    const result = await router.route(phrase, contact);
    assert.equal(result.action, "confirm", phrase);
    assert.equal(result.ok, true, phrase);
    assert.deepEqual(sent, [{ to: "+923001234567", text: "main pohanch gaya hoon" }]);
    assert.match(result.reply!, /Delivery abhi verify nahi hui/);
  }
});

test("negative, qualified, quoted and unrelated phrases never authorize a send", async () => {
  for (const phrase of ["haan mat bhejna", "yes do not send", "haan bhej do lekin pehle text badlo", "he said haan bhej do", "what does send mean", "nahi", "نہیں", "mat bhejo", "cancel", "weather batao"]) {
    let sends = 0;
    const router = new WhatsAppCommandRouter({ isConfigured: () => true, sendMessage: async () => { sends++; return { ok: true }; } });
    await router.route(draftCommand, contact);
    await router.route(phrase, contact);
    assert.equal(sends, 0, phrase);
    assert.notEqual(whatsappConfirmation(phrase), "confirm", phrase);
  }
});

test("unclear confirmations ask locally instead of falling through to AI", async () => {
  const router = new WhatsAppCommandRouter({ isConfigured: () => true, sendMessage: async () => { throw new Error("must not send"); } });
  await router.route(draftCommand, contact);
  const result = await router.route("han bhj do", contact);
  assert.equal(result.matched, true);
  assert.equal(result.action, "confirmation_help");
  assert.equal(result.requiresConfirmation, true);
});

test("new draft supersedes old drafts and repeat confirmation cannot resend them", async () => {
  const sent: string[] = [];
  const router = new WhatsAppCommandRouter({ isConfigured: () => true, sendMessage: async (_to, text) => { sent.push(text); return { ok: true }; } });
  await router.route(draftCommand, contact);
  await router.route("WhatsApp pe Subhaan ko message bhejo ke second draft", contact);
  await router.route("han bhij do", contact);
  assert.equal((await router.route("haan bhej do", contact)).action, "status");
  assert.deepEqual(sent, ["second draft"]);
  assert.equal((await router.route("Okay.", contact)).matched, false);
});

test("overlapping confirmation requests perform only one transport send", async () => {
  let finish!: (value: { ok: boolean }) => void;
  let sends = 0;
  const router = new WhatsAppCommandRouter({ isConfigured: () => true, sendMessage: () => { sends++; return new Promise(resolve => { finish = resolve; }); } });
  await router.route(draftCommand, contact);
  const first = router.route("han bhij do", contact);
  assert.equal((await router.route("haan bhej do", contact)).action, "status");
  finish({ ok: true });
  assert.equal((await first).ok, true);
  assert.equal(sends, 1);
});

test("cancelled, expired, missing and superseded invalid drafts cannot send", async () => {
  let sends = 0;
  let now = 1_000;
  const router = new WhatsAppCommandRouter({ now: () => now, isConfigured: () => true, sendMessage: async () => { sends++; return { ok: true }; } });
  assert.equal((await router.route("han bhij do", contact)).action, "no_pending");
  await router.route(draftCommand, contact);
  now += 120_001;
  assert.equal((await router.route("han bhij do", contact)).action, "no_pending");
  await router.route(draftCommand, contact);
  await router.route("نہیں", contact);
  assert.equal((await router.route("haan bhej do", contact)).action, "no_pending");
  await router.route(draftCommand, contact);
  await router.route("WhatsApp pe Unknown ko message bhejo ke hello", contact);
  await router.route("haan bhej do", contact);
  assert.equal(sends, 0);
});

test("failed or thrown transport results stay local and are never automatically retried", async () => {
  for (const throws of [false, true]) {
    let sends = 0;
    const router = new WhatsAppCommandRouter({ isConfigured: () => true, sendMessage: async () => { sends++; if (throws) throw new Error("private transport detail"); return { ok: false }; } });
    await router.route(draftCommand, contact);
    const result = await router.route("han bhij do", contact);
    assert.equal(result.matched, true);
    assert.equal(result.ok, false);
    assert.doesNotMatch(result.reply!, /private transport detail/);
    assert.match(result.reply!, /chat check karo/);
    await router.route("haan bhej do", contact);
    assert.equal(sends, 1);
  }
});

test("screenshot bhijo kh command retains recipient and exact dictated message", () => {
  assert.deepEqual(parseWhatsAppSendCommand("WhatsApp ph sbhan ko message bhijo kh main phnch gaya hon"), {
    recipient: "sbhan", text: "main phnch gaya hon",
  });
});

test("Roman Urdu send verbs and delimiters work without modifying message body", () => {
  for (const verb of ["bhejo", "bhijo", "bej do", "bhij do", "bhejdo", "bhej dena", "bhejna", "send", "send karo", "send ker do", "kar do", "karo", "kero"]) {
    for (const separator of ["ke", "keh", "kh", "ki", ":", "-"]) {
      const body = "Main phnch gaya hon; Kevin ko 5:30 pe call karna. Message bhejo ke hello!";
      const parsed = parseWhatsAppSendCommand(`WhatsApp ph Subhaan ko message ${verb} ${separator} ${body}`);
      assert.deepEqual(parsed, { recipient: "Subhaan", text: body }, `${verb} ${separator}`);
    }
  }
  assert.deepEqual(parseWhatsAppSendCommand("Hey Max, Subhaan ko WhatsApp pe massage kero ke Main aa gaya"), { recipient: "Subhaan", text: "Main aa gaya" });
  assert.deepEqual(parseWhatsAppSendCommand("WhatsApp pe Subhaan ko message bhijo Kevin is here"), { recipient: "Subhaan", text: "Kevin is here" });
  assert.deepEqual(parseWhatsAppSendCommand("watsapp pe Subhaan ko message bhijo kh hello"), { recipient: "Subhaan", text: "hello" });
});

test("empty or negative send instructions cannot create an actionable draft", async () => {
  let sends = 0;
  for (const phrase of ["WhatsApp pe Subhaan ko message bhejo", "WhatsApp pe Subhaan ko message bhijo kh", "WhatsApp pe Subhaan ko message mat bhijo kh hello", "do not WhatsApp pe Subhaan ko message bhijo kh hello"]) {
    const router = new WhatsAppCommandRouter({ isConfigured: () => true, sendMessage: async () => { sends++; return { ok: true }; } });
    const result = await router.route(phrase, contact);
    assert.notEqual(result.requiresConfirmation, true, phrase);
    await router.route("han bhij do", contact);
  }
  assert.equal(sends, 0);
});

test("misspelled contact is never guessed and message text is not reported missing", async () => {
  let sends = 0;
  const router = new WhatsAppCommandRouter({ isConfigured: () => true, sendMessage: async () => { sends++; return { ok: true }; } });
  const result = await router.route("WhatsApp ph sbhan ko message bhijo kh main phnch gaya hon", contact);
  assert.equal(result.action, "missing_contact");
  assert.equal(result.message, "main phnch gaya hon");
  assert.doesNotMatch(result.reply!, /Message ka exact text bhi bolo/);
  await router.route("han bhij do", contact);
  assert.equal(sends, 0);
});

test("corrected contact with screenshot wording sends only after confirmation", async () => {
  const sent: string[] = [];
  const router = new WhatsAppCommandRouter({ isConfigured: () => true, sendMessage: async (_to, text) => { sent.push(text); return { ok: true }; } });
  const draft = await router.route("WhatsApp ph Subhaan ko message bhijo kh main phnch gaya hon", contact);
  assert.equal(draft.requiresConfirmation, true);
  assert.equal(sent.length, 0);
  await router.route("han bhij do", contact);
  assert.deepEqual(sent, ["main phnch gaya hon"]);
});
