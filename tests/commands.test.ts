import assert from "node:assert/strict";
import test from "node:test";
import { parseVoiceCommand, voiceCommandCompletions } from "../src/commands.ts";

test("an empty argument turns voice on", () => {
	assert.deepEqual(parseVoiceCommand(""), { kind: "on" });
	assert.deepEqual(parseVoiceCommand("on"), { kind: "on" });
});

test("off and status parse", () => {
	assert.deepEqual(parseVoiceCommand("off"), { kind: "off" });
	assert.deepEqual(parseVoiceCommand("status"), { kind: "status" });
});

test("a bare mode reports the current mode", () => {
	assert.deepEqual(parseVoiceCommand("mode"), { kind: "mode", mode: null });
});

test("each supported mode parses", () => {
	for (const mode of ["s2t", "t2s", "s2s"] as const) {
		assert.deepEqual(parseVoiceCommand(`mode ${mode}`), { kind: "mode", mode });
	}
});

test("surrounding and repeated whitespace is trimmed", () => {
	assert.deepEqual(parseVoiceCommand("  mode   t2s  "), { kind: "mode", mode: "t2s" });
});

test("unknown, case-mismatched and trailing arguments are invalid", () => {
	for (const args of ["mode S2S", "mode s2s extra", "on extra", "nope"]) {
		assert.equal(parseVoiceCommand(args), null, `expected null for ${JSON.stringify(args)}`);
	}
});

test("an empty prefix offers every subcommand", () => {
	assert.deepEqual(
		voiceCommandCompletions("")?.map((item) => item.value),
		["on", "off", "status", "mode"],
	);
});

test("a partial first token is filtered", () => {
	assert.deepEqual(
		voiceCommandCompletions("mo")?.map((item) => item.value),
		["mode"],
	);
});

test("mode offers every mode, including after the trailing space", () => {
	const expected = ["mode s2t", "mode t2s", "mode s2s"];
	assert.deepEqual(
		voiceCommandCompletions("mode")?.map((item) => item.value),
		expected,
	);
	assert.deepEqual(
		voiceCommandCompletions("mode ")?.map((item) => item.value),
		expected,
	);
	assert.deepEqual(
		voiceCommandCompletions("mode ")?.map((item) => item.label),
		["s2t", "t2s", "s2s"],
	);
});

test("a partial mode filters the modes", () => {
	assert.deepEqual(
		voiceCommandCompletions("mode s")?.map((item) => item.value),
		["mode s2t", "mode s2s"],
	);
});

test("a completed argument offers nothing", () => {
	assert.equal(voiceCommandCompletions("on "), null);
	assert.equal(voiceCommandCompletions("mode s2s "), null);
});
