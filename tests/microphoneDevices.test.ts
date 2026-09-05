import test from "node:test";
import assert from "node:assert/strict";
import { chooseMicrophoneDevice } from "../src/voice/microphoneDevices";

const devices = [
  { deviceId: "virtual", label: "Microphone (WO Mic Device)" },
  { deviceId: "physical", label: "Microphone (Realtek High Definition Audio)" },
];

test("physical microphone replaces a virtual default", () => {
  assert.equal(chooseMicrophoneDevice(devices, "virtual"), "physical");
});

test("an explicit microphone selection is preserved", () => {
  assert.equal(chooseMicrophoneDevice(devices, "physical", "virtual"), "virtual");
});

test("a working physical current microphone remains selected", () => {
  assert.equal(chooseMicrophoneDevice(devices, "physical"), "physical");
});
