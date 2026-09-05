import assert from "node:assert/strict";
import test from "node:test";
import { buildRelevantMemoryContext, rankRelevantMemories, searchRelevantMemories } from "../src/server/memoryRelevance";
import { MemoryItem } from "../src/types";

function memory(id: string, content: string, category: MemoryItem["category"] = "User Preferences"): MemoryItem {
  return {
    id,
    sourceId: `TEST-${id}`,
    tag: "USER_CHAT",
    category,
    timestamp: "2026-08-27 00:00:00",
    content,
    importance: "HIGH",
    syncedToCloud: true,
  };
}

const memories = [
  memory("name", "My Name is Test User"),
  memory("father", "My Father Name is Test Father"),
  memory("mother", "Mother name is Test Mother"),
  memory("sister", "My Sister Name is Test Sister"),
  memory("brother", "My Small Brother Name is Test Brother"),
  memory("grandfather", "My GrandFather Name is Test Grandfather"),
  memory("academy", "main Example Academy mein web development admission test dene gaya tha", "Projects"),
  memory("firebase", "User is learning Firebase Authentication and Firestore", "Projects"),
];

test("generic contextual chat does not dump unrelated saved memories", () => {
  assert.deepEqual(rankRelevantMemories("Kya kar raha hai woh?", memories), []);
});

test("domain-specific questions retrieve only genuinely relevant memory", () => {
  assert.deepEqual(rankRelevantMemories("Firebase roadmap batao", memories).map((item) => item.id), ["firebase"]);
});

test("father, walid, and English father queries retrieve the same fact", () => {
  for (const query of ["mere father ka naam kya hai", "mere walid ka naam", "what is my father's name?"]) {
    assert.equal(rankRelevantMemories(query, memories, 3)[0]?.id, "father", query);
  }
});

test("ami normalizes to the saved English mother concept", () => {
  assert.equal(rankRelevantMemories("meri ami ka naam kya hai", memories, 3)[0]?.id, "mother");
});

test("broad family questions retrieve several relations in both languages", () => {
  for (const query of ["mere family background ke bare main kchh btao", "Tell me about my family"]) {
    const ids = new Set(rankRelevantMemories(query, memories, 10).map((item) => item.id));
    for (const expected of ["father", "mother", "sister", "brother", "grandfather"]) {
      assert.ok(ids.has(expected), `${query} did not retrieve ${expected}`);
    }
    assert.equal(ids.has("firebase"), false, `${query} leaked an unrelated project memory`);
  }
});

test("Roman Urdu college question retrieves English education memory", () => {
  assert.equal(rankRelevantMemories("main kis college mein parhta hoon", memories, 3)[0]?.id, "academy");
});

test("context builder injects selected facts and excludes unrelated memories", () => {
  const result = buildRelevantMemoryContext("meri family ke bare mein batao", memories, 10);
  assert.equal(result.diagnostics.candidateCount, memories.length);
  assert.ok(result.context.includes("Test Father"));
  assert.ok(result.context.includes("Test Mother"));
  assert.equal(result.context.includes("Firebase"), false);
});

test("diagnostics expose scores and reasons without changing stored records", () => {
  const before = JSON.stringify(memories);
  const result = searchRelevantMemories("mere walid ka naam", memories, 5);
  assert.ok(result.selected[0].score > 0);
  assert.ok(result.selected[0].reasons.some((reason) => reason.includes("concept:father")));
  assert.equal(JSON.stringify(memories), before);
});

test("screenshot profile questions and explicit bank inspection retrieve saved facts", () => {
  for (const query of [
    "achha mujhe batao to mere bare main kya jante ho",
    "mere baare mein kya pata hai", "what do you know about me?",
    "maine memory bank men saba update kiya hua hai to tum use check kar sakate ho",
    "میرے بارے میں کیا جانتے ہو",
  ]) {
    const result = buildRelevantMemoryContext(query, memories);
    assert.equal(result.status, "FOUND", query);
    assert.ok(result.memories.some((entry) => entry.id === "name"), query);
  }
});

test("no relevant match is not represented to the AI as an empty bank", () => {
  const result = buildRelevantMemoryContext("quantum physics", memories);
  assert.equal(result.status, "NO_MATCH");
  assert.match(result.context, /Saved records: 8/);
  assert.match(result.context, /Do not say the Memory Bank is empty/);
  assert.equal(buildRelevantMemoryContext("what do you know about me", []).status, "EMPTY");
});

test("native-script records are not erased or collapsed as duplicates", () => {
  const saved = [memory("karachi", "میرا شہر کراچی ہے"), memory("lahore", "لاہور میں دوست رہتے ہیں")];
  assert.deepEqual(rankRelevantMemories("کراچی", saved).map((entry) => entry.id), ["karachi"]);
  const hindi = [memory("hindi", "मेरा शहर कराची है")];
  assert.equal(rankRelevantMemories("कराची", hindi)[0]?.id, "hindi");
});
