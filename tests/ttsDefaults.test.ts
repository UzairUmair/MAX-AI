import test from "node:test";
import assert from "node:assert/strict";
import { INITIAL_MODEL_CONFIG } from "../src/data/initialData";
import { GEMINI_TTS_MODEL, migrateTtsConfig, TTS_PROFILE_VERSION } from "../src/config/ttsDefaults";

test("TTS migration removes legacy gateway and output-provider configuration", () => {
  const legacy = {
    ...INITIAL_MODEL_CONFIG,
    ttsProfileVersion: 5,
    ttsGatewayUrl: "https://old-gateway.example.workers.dev",
    ttsPrimaryProvider: "cloudflare",
    ttsSecondaryProvider: "elevenlabs",
    ttsEnglishModel: "@cf/deepgram/aura-1",
    ttsEnglishVoiceId: "zeus",
  } as unknown as typeof INITIAL_MODEL_CONFIG;
  const migrated = migrateTtsConfig(legacy);
  assert.equal(migrated.ttsProfileVersion, TTS_PROFILE_VERSION);
  assert.equal("ttsGatewayUrl" in migrated, false);
  assert.equal(migrated.ttsPrimaryProvider, "gemini");
  assert.equal(migrated.ttsSecondaryProvider, "none");
  assert.equal(migrated.ttsEnglishModel, GEMINI_TTS_MODEL);
  assert.equal(migrated.ttsEnglishVoiceId, "Charon");
  assert.equal(migrated.ttsAudioFormat, "pcm");
});
