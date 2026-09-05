import assert from "node:assert/strict";
import test from "node:test";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { mergeMemoryChanges } from "../src/utils/mergeMemories";
import { StateStore, type PersistentAppState } from "../src/server/stateStore";
import type { MemoryItem } from "../src/types";
import { INITIAL_MODEL_CONFIG, INITIAL_OPERATOR } from "../src/data/initialData";

const item = (id: string, content = id): MemoryItem => ({ id, sourceId: id, content, category: "User Preferences", importance: "HIGH", tag: "USER_CHAT", timestamp: "2026-09-02", syncedToCloud: true });
test("stale UI saves cannot delete new server memories", () => {
  const base = [item("a")];
  assert.deepEqual(mergeMemoryChanges(base, base, [...base, item("server-added")]).map((m) => m.id), ["a", "server-added"]);
});
test("explicit deletion and independent edits merge without resurrecting records", () => {
  const base = [item("a"), item("b")];
  const current = [item("a"), item("b"), item("server")];
  assert.deepEqual(mergeMemoryChanges(base, [item("b", "edited")], current).map((m) => m.content), ["edited", "server"]);
  assert.deepEqual(mergeMemoryChanges(base, base, [item("b")]).map((m) => m.id), ["b"]);
});
test("concurrent edits to one memory require review", () => {
  assert.throws(() => mergeMemoryChanges([item("a")], [item("a", "local")], [item("a", "remote")]), /MEMORY_SYNC_CONFLICT/);
});
test("state restart, backup and corrupted-data protection", (t) => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), "max-state-test-"));
  t.after(() => fs.rmSync(directory, { recursive: true, force: true }));
  const file = path.join(directory, "state.json");
  const state: Omit<PersistentAppState, "updatedAt"> = { memories: [item("a")], config: INITIAL_MODEL_CONFIG, operator: INITIAL_OPERATOR, tasks: [], devices: [], rules: [], activityLogs: [] };
  const store = new StateStore(file);
  store.set(state);
  store.set({ ...state, memories: [...state.memories, item("b")] });
  assert.equal(new StateStore(file).get()?.memories.length, 2);
  assert.equal(JSON.parse(fs.readFileSync(`${file}.bak`, "utf8")).memories.length, 1);
  fs.writeFileSync(file, "corrupted input");
  const broken = new StateStore(file);
  assert.equal(broken.isAvailable(), false);
  assert.throws(() => broken.set(state), /MEMORY_SERVICE_ERROR/);
  assert.equal(fs.readFileSync(file, "utf8"), "corrupted input");
});
