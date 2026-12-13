import assert from "node:assert/strict";
import test from "node:test";
import { formatStatus, formatVoiceStatusLine } from "../src/ui/status.ts";

const plain = {
	recording: (text: string) => text,
	speaking: (text: string) => text,
	muted: (text: string) => text,
};
const tagged = {
	recording: (text: string) => `<record>${text}</record>`,
	speaking: (text: string) => `<speak>${text}</speak>`,
	muted: (text: string) => `<mute>${text}</mute>`,
};

test("an off session shows no status row", () => {
	assert.equal(formatStatus("off", "s2s", "", plain), undefined);
});

test("an armed session shows the steady glyph without a meter", () => {
	assert.equal(formatStatus("armed", "s2s", "██████", plain), "\ueabc | s2s | voice enabled");
});

test("a listening session shows the recording glyph, the label and the live meter", () => {
	assert.equal(
		formatStatus("listening", "s2s", "▁▂▃▄▅▆", plain),
		"\uf111 | s2s | listening… | ▁▂▃▄▅▆",
	);
});

test("a finalizing session shows the steady glyph, the label and the marquee", () => {
	assert.equal(
		formatStatus("finalizing", "s2s", "█▁▁▁▁▁", plain),
		"\ueabc | s2s | finalizing… | █▁▁▁▁▁",
	);
});

test("a speaking session shows the speaking glyph, the label and the marquee", () => {
	assert.equal(
		formatStatus("speaking", "s2s", "▁▁█▁▁▁", plain),
		"\uf111 | s2s | speaking… | ▁▁█▁▁▁",
	);
});

test("the mode is shown as configured", () => {
	assert.equal(formatStatus("armed", "t2s", "", plain), "\ueabc | t2s | voice enabled");
	assert.equal(
		formatStatus("listening", "s2t", "▁▁▁▁▁▁", plain),
		"\uf111 | s2t | listening… | ▁▁▁▁▁▁",
	);
});

test("the listening glyph is the recording colour and the speaking glyph the speaking one", () => {
	assert.ok(
		formatStatus("listening", "s2s", "▁▁▁▁▁▁", tagged)?.startsWith("<record>\uf111</record>"),
	);
	assert.ok(formatStatus("speaking", "s2s", "▁▁▁▁▁▁", tagged)?.startsWith("<speak>\uf111</speak>"));
	assert.ok(formatStatus("finalizing", "s2s", "▁▁▁▁▁▁", tagged)?.startsWith("\ueabc"));
	assert.ok(formatStatus("armed", "s2s", "", tagged)?.startsWith("\ueabc"));
});

test("the pipes and the mode are muted", () => {
	const row = formatStatus("listening", "s2s", "▁▁▁▁▁▁", tagged);
	assert.ok(row?.includes("<mute> | </mute>"));
	assert.ok(row?.includes("<mute>s2s</mute>"));
});

test("a ready key with no removals reports the file size", () => {
	assert.equal(
		formatVoiceStatusLine(
			"off",
			"t2s",
			{ kind: "ready", keysInFile: 3, removed: 0, envRejected: false },
			"/tmp/keys.json",
		),
		"voice-mode: off (t2s) — key: ready (3 in file)",
	);
});

test("an engaged session reports the key as in use", () => {
	assert.equal(
		formatVoiceStatusLine("listening", "s2s", { kind: "in-use" }, "/tmp/keys.json"),
		"voice-mode: listening (s2s) — key: in use",
	);
});

test("an environment key is reported as env", () => {
	assert.equal(
		formatVoiceStatusLine("off", "s2s", { kind: "env" }, "/tmp/keys.json"),
		"voice-mode: off (s2s) — key: env",
	);
});

test("a rejected environment key with a file fallback reports both", () => {
	assert.equal(
		formatVoiceStatusLine(
			"off",
			"s2s",
			{ kind: "ready", keysInFile: 2, removed: 0, envRejected: true },
			"/tmp/keys.json",
		),
		"voice-mode: off (s2s) — key: env rejected — file: 2",
	);
});

test("one removed key is reported in the singular", () => {
	assert.equal(
		formatVoiceStatusLine(
			"off",
			"s2s",
			{ kind: "ready", keysInFile: 2, removed: 1, envRejected: false },
			"/tmp/keys.json",
		),
		"voice-mode: off (s2s) — key: ready (1 rejected key removed)",
	);
});

test("several removed keys are reported in the plural", () => {
	assert.equal(
		formatVoiceStatusLine(
			"off",
			"s2s",
			{ kind: "ready", keysInFile: 1, removed: 2, envRejected: false },
			"/tmp/keys.json",
		),
		"voice-mode: off (s2s) — key: ready (2 rejected keys removed)",
	);
});

test("no usable key points at the keys file", () => {
	assert.equal(
		formatVoiceStatusLine("off", "s2s", { kind: "none", envRejected: false }, "/tmp/keys.json"),
		"voice-mode: off (s2s) — no usable key — see /tmp/keys.json",
	);
});

test("no usable key after a rejected environment key says so", () => {
	assert.equal(
		formatVoiceStatusLine("off", "s2s", { kind: "none", envRejected: true }, "/tmp/keys.json"),
		"voice-mode: off (s2s) — no usable key (DEEPGRAM_API_KEY rejected) — see /tmp/keys.json",
	);
});

test("an aborted probe reports the key as unverified", () => {
	assert.equal(
		formatVoiceStatusLine("armed", "s2t", { kind: "unverified" }, "/tmp/keys.json"),
		"voice-mode: armed (s2t) — key unverified — Deepgram unreachable",
	);
});
