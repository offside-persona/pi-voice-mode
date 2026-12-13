import assert from "node:assert/strict";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { loadVoiceConfig } from "../src/config/load.ts";
import { DEFAULT_VOICE_CONFIG, type VoiceConfig } from "../src/config/schema.ts";

function freshDir(): string {
	return mkdtempSync(join(tmpdir(), "voice-config-"));
}

function writeFixture(dir: string, value: unknown): string {
	const path = join(dir, "voice-mode.json");
	writeFileSync(path, JSON.stringify(value));
	return path;
}

function load(dir: string, value: unknown): { config: VoiceConfig; error?: string } {
	return loadVoiceConfig(writeFixture(dir, value));
}

test("a missing file yields the defaults", () => {
	const dir = freshDir();
	const result = loadVoiceConfig(join(dir, "none.json"));
	assert.deepEqual(result, { config: DEFAULT_VOICE_CONFIG });
});

test("an empty object yields the defaults", () => {
	const dir = freshDir();
	const result = load(dir, {});
	assert.deepEqual(result, { config: DEFAULT_VOICE_CONFIG });
});

test("the defaults match the documented table exactly", () => {
	assert.deepEqual(DEFAULT_VOICE_CONFIG, {
		defaultMode: "s2s",
		stopPhrase: "I am done",
		offPhrase: "voice mode off",
		finalizeTimeout: 3000,
		pcmPrebufferBytes: 64000,
		deepgram: { baseUrl: "https://api.deepgram.com", authProbeTimeout: 3000 },
		stt: {
			model: "nova-3",
			language: "en",
			sampleRate: 16000,
			endpointing: 300,
			interimResults: true,
			punctuate: true,
			smartFormat: true,
		},
		tts: {
			model: "flux-rufus-en",
			speed: 1.3,
			expressivity: 0,
			sampleRate: 24000,
			chunkChars: 1800,
			stallTimeout: 20000,
		},
		audio: {
			capture: {
				command: "ffmpeg",
				args: [
					"-hide_banner",
					"-nostdin",
					"-loglevel",
					"error",
					"-f",
					"pulse",
					"-i",
					"default",
					"-f",
					"s16le",
					"-ar",
					"16000",
					"-ac",
					"1",
					"-",
				],
			},
			playback: {
				command: "ffplay",
				args: [
					"-nodisp",
					"-autoexit",
					"-loglevel",
					"error",
					"-f",
					"s16le",
					"-sample_rate",
					"24000",
					"-ch_layout",
					"mono",
					"-",
				],
			},
		},
		debug: { enabled: false, path: "/tmp/voice-debug.log" },
	});
});

test("malformed JSON yields defaults and an error", () => {
	const dir = freshDir();
	const path = join(dir, "voice-mode.json");
	writeFileSync(path, "{");
	const result = loadVoiceConfig(path);
	assert.deepEqual(result.config, DEFAULT_VOICE_CONFIG);
	assert.ok(typeof result.error === "string" && result.error.length > 0);
});

test("a non-object root yields defaults and an error", () => {
	const dir = freshDir();
	const result = load(dir, []);
	assert.deepEqual(result.config, DEFAULT_VOICE_CONFIG);
	assert.ok(result.error && result.error.length > 0);
});

test("unknown top-level keys are ignored", () => {
	const dir = freshDir();
	const result = load(dir, { extra: 1, stopPhrase: "over" });
	assert.equal(result.config.stopPhrase, "over");
	assert.equal(result.error, undefined);
});

test("a valid file overrides every setting", () => {
	const dir = freshDir();
	const result = load(dir, {
		defaultMode: "t2s",
		stopPhrase: "over",
		offPhrase: "voice off",
		finalizeTimeout: 8000,
		pcmPrebufferBytes: 0,
		deepgram: { baseUrl: "https://example.test", authProbeTimeout: 1500 },
		stt: {
			model: "nova-2",
			language: "de",
			sampleRate: 8000,
			endpointing: 10,
			interimResults: false,
			punctuate: false,
			smartFormat: false,
		},
		tts: {
			model: "flux-asteria-en",
			speed: 0.8,
			expressivity: -2,
			sampleRate: 48000,
			chunkChars: 100,
			stallTimeout: 1000,
		},
		audio: {
			capture: { command: "arecord", args: ["-q"] },
			playback: { command: "aplay", args: ["-q"] },
		},
		debug: { enabled: true, path: "/tmp/other.log" },
	});
	assert.deepEqual(result.config, {
		defaultMode: "t2s",
		stopPhrase: "over",
		offPhrase: "voice off",
		finalizeTimeout: 8000,
		pcmPrebufferBytes: 0,
		deepgram: { baseUrl: "https://example.test", authProbeTimeout: 1500 },
		stt: {
			model: "nova-2",
			language: "de",
			sampleRate: 8000,
			endpointing: 10,
			interimResults: false,
			punctuate: false,
			smartFormat: false,
		},
		tts: {
			model: "flux-asteria-en",
			speed: 0.8,
			expressivity: -2,
			sampleRate: 48000,
			chunkChars: 100,
			stallTimeout: 1000,
		},
		audio: {
			capture: { command: "arecord", args: ["-q"] },
			playback: { command: "aplay", args: ["-q"] },
		},
		debug: { enabled: true, path: "/tmp/other.log" },
	});
	assert.equal(result.error, undefined);
});

test("an empty stop phrase is accepted", () => {
	const dir = freshDir();
	const result = load(dir, { stopPhrase: "" });
	assert.equal(result.config.stopPhrase, "");
	assert.equal(result.error, undefined);
});

test("a non-string stop phrase falls back with an error", () => {
	const dir = freshDir();
	const result = load(dir, { stopPhrase: 5 });
	assert.equal(result.config.stopPhrase, DEFAULT_VOICE_CONFIG.stopPhrase);
	assert.ok(result.error?.includes("stopPhrase"));
});

test("offPhrase defaults to the shipped phrase", () => {
	const dir = freshDir();
	assert.equal(loadVoiceConfig(join(dir, "none.json")).config.offPhrase, "voice mode off");
});

test("offPhrase accepts a custom phrase and is trimmed", () => {
	const dir = freshDir();
	const result = load(dir, { offPhrase: "  voice off  " });
	assert.equal(result.config.offPhrase, "voice off");
	assert.equal(result.error, undefined);
});

test("an empty offPhrase disables the feature without an error", () => {
	const dir = freshDir();
	const result = load(dir, { offPhrase: "" });
	assert.equal(result.config.offPhrase, "");
	assert.equal(result.error, undefined);
});

test("a non-string offPhrase falls back with an error", () => {
	const dir = freshDir();
	const result = load(dir, { offPhrase: true });
	assert.equal(result.config.offPhrase, "voice mode off");
	assert.ok(result.error?.includes("offPhrase"));
});

test("defaultMode defaults to s2s", () => {
	const dir = freshDir();
	assert.equal(loadVoiceConfig(join(dir, "none.json")).config.defaultMode, "s2s");
	assert.equal(load(dir, {}).config.defaultMode, "s2s");
});

test("each supported mode is accepted", () => {
	const dir = freshDir();
	for (const mode of ["s2t", "t2s", "s2s"]) {
		const result = load(dir, { defaultMode: mode });
		assert.equal(result.config.defaultMode, mode);
		assert.equal(result.error, undefined);
	}
});

test("an unknown mode falls back to s2s with an error", () => {
	const dir = freshDir();
	const result = load(dir, { defaultMode: "s4s" });
	assert.equal(result.config.defaultMode, "s2s");
	assert.ok(result.error?.includes("defaultMode"));
});

test("a timeout outside the range falls back with an error", () => {
	const dir = freshDir();
	for (const value of [499, 30001]) {
		const result = load(dir, { finalizeTimeout: value });
		assert.equal(result.config.finalizeTimeout, 3000);
		assert.ok(result.error?.includes("finalizeTimeout"));
	}
});

test("a non-integer timeout falls back with an error", () => {
	const dir = freshDir();
	const result = load(dir, { finalizeTimeout: 3000.5 });
	assert.equal(result.config.finalizeTimeout, 3000);
	assert.ok(result.error?.includes("finalizeTimeout"));
});

test("a non-object stt section falls back with an error", () => {
	const dir = freshDir();
	const result = load(dir, { stt: "x" });
	assert.deepEqual(result.config.stt, DEFAULT_VOICE_CONFIG.stt);
	assert.ok(result.error?.includes("stt"));
});

test("an empty stt model falls back with an error", () => {
	const dir = freshDir();
	const result = load(dir, { stt: { model: "  " } });
	assert.equal(result.config.stt.model, "nova-3");
	assert.ok(result.error?.includes("stt.model"));
});

test("stt language overrides the default", () => {
	const dir = freshDir();
	const result = load(dir, { stt: { language: "de" } });
	assert.equal(result.config.stt.language, "de");
	assert.equal(result.config.stt.model, "nova-3");
});

test("the deepgram base url keeps a trailing slash as written", () => {
	const dir = freshDir();
	const result = load(dir, { deepgram: { baseUrl: "https://example.test/dg/" } });
	assert.equal(result.config.deepgram.baseUrl, "https://example.test/dg/");
	assert.equal(result.error, undefined);
});

test("a non-http base url is rejected", () => {
	const dir = freshDir();
	const result = load(dir, { deepgram: { baseUrl: "ftp://example.test" } });
	assert.equal(result.config.deepgram.baseUrl, DEFAULT_VOICE_CONFIG.deepgram.baseUrl);
	assert.ok(result.error?.includes("deepgram.baseUrl"));
});

test("tts defaults match the shipped constants", () => {
	const dir = freshDir();
	assert.deepEqual(loadVoiceConfig(join(dir, "none.json")).config.tts, {
		model: "flux-rufus-en",
		speed: 1.3,
		expressivity: 0,
		sampleRate: 24000,
		chunkChars: 1800,
		stallTimeout: 20000,
	});
});

test("the speed grid boundaries are accepted", () => {
	const dir = freshDir();
	for (const speed of [0.5, 1.5, 0.95]) {
		const result = load(dir, { tts: { speed } });
		assert.equal(result.config.tts.speed, speed);
		assert.equal(result.error, undefined);
	}
});

test("a speed outside 0.5-1.5 falls back with an error", () => {
	const dir = freshDir();
	for (const speed of [0.45, 1.55]) {
		const result = load(dir, { tts: { speed } });
		assert.equal(result.config.tts.speed, 1.3);
		assert.ok(result.error?.includes("tts.speed"));
	}
});

test("a speed off the 0.05 grid falls back with an error", () => {
	const dir = freshDir();
	for (const speed of [1.33, 0.51]) {
		const result = load(dir, { tts: { speed } });
		assert.equal(result.config.tts.speed, 1.3);
		assert.ok(result.error?.includes("tts.speed"));
	}
});

test("a non-number speed falls back with an error", () => {
	const dir = freshDir();
	const result = load(dir, { tts: { speed: "fast" } });
	assert.equal(result.config.tts.speed, 1.3);
	assert.ok(result.error?.includes("tts.speed"));
});

test("expressivity accepts the full range and rejects the rest", () => {
	const dir = freshDir();
	for (const value of [-2, 0, 2]) {
		const result = load(dir, { tts: { expressivity: value } });
		assert.equal(result.config.tts.expressivity, value);
		assert.equal(result.error, undefined);
	}
	for (const value of [-3, 3, 0.5, "x"]) {
		const result = load(dir, { tts: { expressivity: value } });
		assert.equal(result.config.tts.expressivity, 0);
		assert.ok(result.error?.includes("tts.expressivity"), `expected an error for ${String(value)}`);
	}
});

test("a non-object tts section falls back with an error", () => {
	const dir = freshDir();
	const result = load(dir, { tts: [] });
	assert.deepEqual(result.config.tts, DEFAULT_VOICE_CONFIG.tts);
	assert.ok(result.error?.includes("tts"));
});

test("one invalid tts field does not discard the others", () => {
	const dir = freshDir();
	const result = load(dir, { tts: { model: "flux-asteria-en", speed: 9 } });
	assert.equal(result.config.tts.model, "flux-asteria-en");
	assert.equal(result.config.tts.speed, 1.3);
	assert.ok(result.error?.includes("tts.speed"));
});

test("a capture half without args is rejected while its default is kept", () => {
	const dir = freshDir();
	const result = load(dir, {
		audio: {
			capture: { command: "arecord" },
			playback: { command: "ffplay", args: ["-nodisp"] },
		},
	});
	assert.ok(result.error?.includes("audio.capture.args must be an array of strings"));
	assert.equal(result.config.audio.capture.command, "arecord");
	assert.deepEqual(result.config.audio.capture.args, DEFAULT_VOICE_CONFIG.audio.capture.args);
	assert.deepEqual(result.config.audio.playback, { command: "ffplay", args: ["-nodisp"] });
});

test("a supplied capture argv is used verbatim", () => {
	const dir = freshDir();
	const args = ["-f", "alsa", "-i", "default", "-f", "s16le", "-ar", "16000", "-ac", "1", "-"];
	const result = load(dir, {
		audio: {
			capture: { command: "arecord", args },
			playback: { command: "ffplay", args: ["-nodisp"] },
		},
	});
	assert.deepEqual(result.config.audio.capture.args, args);
});

test("stt.sampleRate 48000 generates capture args with a matching -ar", () => {
	const dir = freshDir();
	const result = load(dir, { stt: { sampleRate: 48000 } });
	const args = result.config.audio.capture.args;
	assert.equal(args[args.indexOf("-ar") + 1], "48000");
});

test("a missing audio half is reported and its default kept", () => {
	const dir = freshDir();
	const result = load(dir, {
		audio: { capture: { command: "arecord", args: [] } },
	});
	assert.ok(result.error?.includes("audio.playback must be an object"));
	assert.deepEqual(result.config.audio.playback, DEFAULT_VOICE_CONFIG.audio.playback);
});

test("a non-object audio section falls back with an error", () => {
	const dir = freshDir();
	const result = load(dir, { audio: [] });
	assert.deepEqual(result.config.audio, DEFAULT_VOICE_CONFIG.audio);
	assert.ok(result.error?.includes("audio"));
});

test("every invalid field falls back with its documented message", () => {
	const dir = freshDir();
	const cases: [unknown, string][] = [
		[{ defaultMode: "s4s" }, "defaultMode must be one of s2t, t2s, s2s"],
		[{ stopPhrase: 5 }, "stopPhrase must be a string"],
		[{ offPhrase: 5 }, "offPhrase must be a string"],
		[{ finalizeTimeout: 499 }, "finalizeTimeout must be an integer between 500 and 30000"],
		[{ pcmPrebufferBytes: 262145 }, "pcmPrebufferBytes must be an integer between 0 and 262144"],
		[{ deepgram: { baseUrl: "ftp://x" } }, "deepgram.baseUrl must be an http(s) URL"],
		[
			{ deepgram: { authProbeTimeout: 499 } },
			"deepgram.authProbeTimeout must be an integer between 500 and 30000",
		],
		[{ stt: { model: "" } }, "stt.model must be a non-empty string"],
		[{ stt: { language: "" } }, "stt.language must be a non-empty string"],
		[{ stt: { sampleRate: 7999 } }, "stt.sampleRate must be an integer between 8000 and 48000"],
		[{ stt: { endpointing: 9 } }, "stt.endpointing must be an integer between 10 and 5000"],
		[{ stt: { interimResults: "yes" } }, "stt.interimResults must be a boolean"],
		[{ stt: { punctuate: 1 } }, "stt.punctuate must be a boolean"],
		[{ stt: { smartFormat: null } }, "stt.smartFormat must be a boolean"],
		[{ tts: { model: "" } }, "tts.model must be a non-empty string"],
		[{ tts: { speed: 1.33 } }, "tts.speed must be a number between 0.5 and 1.5 in 0.05 steps"],
		[{ tts: { expressivity: 3 } }, "tts.expressivity must be an integer between -2 and 2"],
		[
			{ tts: { sampleRate: 12345 } },
			"tts.sampleRate must be one of 8000, 16000, 24000, 32000, 44100, 48000",
		],
		[{ tts: { chunkChars: 99 } }, "tts.chunkChars must be an integer between 100 and 2000"],
		[{ tts: { stallTimeout: 999 } }, "tts.stallTimeout must be an integer between 1000 and 120000"],
		[
			{
				audio: {
					capture: { command: "", args: [] },
					playback: { command: "ffplay", args: [] },
				},
			},
			"audio.capture.command must be a non-empty string",
		],
		[
			{
				audio: {
					capture: { command: "ffmpeg", args: "x" },
					playback: { command: "ffplay", args: [] },
				},
			},
			"audio.capture.args must be an array of strings",
		],
		[
			{
				audio: {
					capture: { command: "ffmpeg", args: [] },
					playback: { command: "", args: [] },
				},
			},
			"audio.playback.command must be a non-empty string",
		],
		[
			{
				audio: {
					capture: { command: "ffmpeg", args: [] },
					playback: { command: "ffplay", args: [1] },
				},
			},
			"audio.playback.args must be an array of strings",
		],
		[{ debug: { enabled: "yes" } }, "debug.enabled must be a boolean"],
		[{ debug: { path: "" } }, "debug.path must be a non-empty string"],
	];

	for (const [value, message] of cases) {
		const result = load(dir, value);
		assert.equal(result.error, message, `expected ${message} for ${JSON.stringify(value)}`);
	}
});
