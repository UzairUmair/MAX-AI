import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";

test("WhatsApp alert owns fixed safe-area positioning instead of inheriting hud-panel flow", () => {
  const app = fs.readFileSync("src/App.tsx", "utf8");
  const component = fs.readFileSync("src/components/WhatsAppAlertToast.tsx", "utf8");
  const css = fs.readFileSync("src/index.css", "utf8");

  assert.match(app, /<WhatsAppAlertToast/);
  assert.doesNotMatch(component, /className="[^"]*hud-panel/);
  assert.match(css, /\.max-message-alert\s*\{[\s\S]*?position:\s*fixed;/);
  assert.match(css, /right:\s*max\(1rem,\s*env\(safe-area-inset-right\)\)/);
  assert.match(css, /width:\s*min\(23rem,\s*calc\(100vw - 2rem\)\)/);
});

test("WhatsApp alert is accessible, dismissible and automatically expires", () => {
  const component = fs.readFileSync("src/components/WhatsAppAlertToast.tsx", "utf8");
  assert.match(component, /aria-live="polite"/);
  assert.match(component, /aria-label="Dismiss WhatsApp alert"/);
  assert.match(component, /window\.setTimeout\(onDismiss, 12_000\)/);
});
