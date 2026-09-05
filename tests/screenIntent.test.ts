import assert from "node:assert/strict";
import test from "node:test";
import { canExecuteDirectScreenAction } from "../src/server/screenControl";

test("negated and informational phrases cannot execute screen actions", () => {
  assert.equal(canExecuteDirectScreenAction("Don't open YouTube"), false);
  assert.equal(canExecuteDirectScreenAction("VS Code mat kholo"), false);
  assert.equal(canExecuteDirectScreenAction("How do I open Chrome?"), false);
  assert.equal(canExecuteDirectScreenAction("settings kaise open hoti hain"), false);
});

test("explicit English and Roman Urdu instructions remain executable", () => {
  assert.equal(canExecuteDirectScreenAction("Please open YouTube"), true);
  assert.equal(canExecuteDirectScreenAction("VS Code khol do"), true);
});

