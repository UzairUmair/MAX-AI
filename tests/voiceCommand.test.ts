import assert from "node:assert/strict";
import test from "node:test";
import { interpretVoiceCommand } from "../src/server/voiceCommand";
import { isYouTubeMediaFollowup } from "../src/server/screenControl";
import { screenControlService } from "../src/server/screenControl";

const entityCases: Array<[string, string, string]> = [
  ["YouTube kholo", "OPEN_APP", "youtube"],
  ["iotob kholo", "OPEN_APP", "youtube"],
  ["utube open karo", "OPEN_APP", "youtube"],
  ["YouTube open karo", "OPEN_APP", "youtube"],
  ["open YouTube", "OPEN_APP", "youtube"],
  ["Chrome kholo", "OPEN_APP", "chrome"],
  ["crome open karo", "OPEN_APP", "chrome"],
  ["Spotify chalao", "PLAY_MEDIA", "spotify"],
  ["settings kholo", "OPEN_APP", "settings"],
  ["calculator open kar do", "OPEN_APP", "calculator"],
  ["command center band karo", "CLOSE_APP", "command-center"],
];

for (const [command, intent, entity] of entityCases) {
  test(`understands ${command}`, () => {
    const result = interpretVoiceCommand(command);
    assert.equal(result.intent, intent);
    assert.equal(result.matchedEntity?.id, entity);
    assert.ok(result.confidence >= 0.78, `${command} confidence was ${result.confidence}`);
  });
}

test("understands volume variants", () => {
  assert.deepEqual(
    { intent: interpretVoiceCommand("volume kam karo").intent, direction: interpretVoiceCommand("volume kam karo").direction },
    { intent: "VOLUME", direction: "down" },
  );
  assert.equal(interpretVoiceCommand("volume thora increase karo").direction, "up");
});

test("extracts platform and query separately", () => {
  const youtube = interpretVoiceCommand("YouTube pe music search karo");
  assert.equal(youtube.intent, "SEARCH");
  assert.equal(youtube.matchedEntity?.id, "youtube");
  assert.equal(youtube.query, "music");

  const google = interpretVoiceCommand("Google pe weather search karo");
  assert.equal(google.matchedEntity?.id, "google");
  assert.equal(google.query, "weather");
});

test("recognizes a short YouTube playback confirmation instead of searching for its words", () => {
  assert.equal(isYouTubeMediaFollowup("yes song"), true);
  assert.equal(isYouTubeMediaFollowup("haan, song play karo"), true);
  assert.equal(isYouTubeMediaFollowup("Ducky Bhai latest video"), false);
});

test("routes natural latest-video requests to a YouTube search action", async () => {
  for (const command of [
    "YouTube pe latest Technical Guruji ki video chalao",
    "Technical Guruji ki newest video YouTube pe kholo",
    "YouTube par Technical Guruji search karo",
    "latest Technical Guruji video play karo",
  ]) {
    const parsed = interpretVoiceCommand(command);
    assert.equal(parsed.intent, "SEARCH", command);
    assert.equal(parsed.matchedEntity?.id, "youtube", command);
    assert.match(parsed.query || "", /technical guruji/i, command);
    const routed = await screenControlService.route(command, { dryRun: true, requestId: `youtube-${command}` });
    assert.equal(routed.matched, true, command);
    assert.equal(routed.ok, true, command);
    assert.equal(routed.action, "search_youtube", command);
  }
});

test("routes the observed Urdu STT YouTube spelling before generic web search", async () => {
  const command = "YouTube ph Ducky Bhai ki latest video chla do";
  const parsed = interpretVoiceCommand(command);
  assert.equal(parsed.intent, "SEARCH");
  assert.equal(parsed.matchedEntity?.id, "youtube");
  assert.match(parsed.query || "", /ducky bhai.*latest video/i);
  const routed = await screenControlService.route(command, { dryRun: true, requestId: "observed-youtube-stt" });
  assert.equal(routed.action, "search_youtube");
});

test("routes generic song and creator phrases to dynamic YouTube search", async () => {
  const cases: Array<[string, RegExp]> = [
    ["Ye Tune Kya Kiya song play karo", /ye tune kya kiya song/i],
    ["Ducky Bhai ka latest vlog chalao", /ducky bhai.*latest vlog/i],
    ["Ducky Bhai ki 24 hour in the car wali video kholo", /ducky bhai.*24 hour.*car.*video/i],
    ["Brother movie trailer play karo", /brother movie trailer/i],
  ];
  for (const [command, expected] of cases) {
    const parsed = interpretVoiceCommand(command);
    assert.equal(parsed.intent, "SEARCH", command);
    assert.equal(parsed.matchedEntity?.id, "youtube", command);
    assert.match(parsed.query || "", expected, command);
    const routed = await screenControlService.route(command, { dryRun: true, requestId: `generic-media-${command}` });
    assert.equal(routed.action, "search_youtube", command);
  }
});

test("corrupted commands reach the actual fast command router", async () => {
  for (const command of ["iotob kholo", "utube open karo", "crome open karo", "Spotify chalao", "settings kholo", "calculator open kar do", "YouTube pe music search karo", "Google pe weather search karo"]) {
    const result = await screenControlService.route(command, { dryRun: true, requestId: `test-${command}` });
    assert.equal(result.matched, true, command);
    assert.equal(result.ok, true, command);
  }
});
