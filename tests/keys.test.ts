import assert from "node:assert/strict";
import {
	existsSync,
	mkdtempSync,
	readdirSync,
	readFileSync,
	statSync,
	writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import type { KeyVerdict } from "../src/deepgram/key-probe.ts";
import {
	loadVoiceKeys,
	type ResolveKeysInput,
	resolveVoiceKeys,
	saveVoiceKeys,
	voiceKeysPath,
} from "../src/deepgram/keys.ts";

function freshDir(): string {
	return mkdtempSync(join(tmpdir(), "voice-keys-"));
}

test("the keys file lives next to the config, as voice-mode-keys.json", () => {
	assert.ok(voiceKeysPath().endsWith("voice-mode-keys.json"));
	assert.ok(voiceKeysPath().startsWith("/"));
});

test("a missing keys file is an empty list, not an error", () => {
	const dir = freshDir();
	assert.deepEqual(loadVoiceKeys(join(dir, "none.json")), { keys: [] });
});

test("a bare array of strings is read in order and trimmed", () => {
	const dir = freshDir();
	const path = join(dir, "keys.json");
	writeFileSync(path, JSON.stringify(["  first  ", "second"]));
	assert.deepEqual(loadVoiceKeys(path), { keys: ["first", "second"] });
});

test("malformed JSON yields no keys and an error", () => {
	const dir = freshDir();
	const path = join(dir, "keys.json");
	writeFileSync(path, "[");
	const result = loadVoiceKeys(path);
	assert.deepEqual(result.keys, []);
	assert.ok(result.error && result.error.length > 0);
});

test("a non-array root yields no keys and an error", () => {
	const dir = freshDir();
	const path = join(dir, "keys.json");
	writeFileSync(path, JSON.stringify({ keys: ["a"] }));
	const result = loadVoiceKeys(path);
	assert.deepEqual(result.keys, []);
	assert.ok(result.error && result.error.length > 0);
});

test("non-string and empty entries are dropped with one error line per entry", () => {
	const dir = freshDir();
	const path = join(dir, "keys.json");
	writeFileSync(path, JSON.stringify(["a", 42, "   ", null, "b"]));
	const result = loadVoiceKeys(path);
	assert.deepEqual(result.keys, ["a", "b"]);
	assert.ok(result.error?.includes("[1]"));
	assert.ok(result.error?.includes("[2]"));
	assert.ok(result.error?.includes("[3]"));
});

test("saving writes a 2-space array with a trailing newline", () => {
	const dir = freshDir();
	const path = join(dir, "keys.json");
	assert.deepEqual(saveVoiceKeys(["dg-key-1", "dg-key-2"], path), { ok: true });
	assert.equal(readFileSync(path, "utf8"), '[\n  "dg-key-1",\n  "dg-key-2"\n]\n');
});

test("an empty list is saved as an empty array, not deleted", () => {
	const dir = freshDir();
	const path = join(dir, "keys.json");
	assert.deepEqual(saveVoiceKeys([], path), { ok: true });
	assert.equal(readFileSync(path, "utf8"), "[]\n");
	assert.ok(existsSync(path));
});

test("saving replaces the previous contents and leaves mode 0600", () => {
	const dir = freshDir();
	const path = join(dir, "keys.json");
	writeFileSync(path, JSON.stringify(["a", "b", "c", "d"]), { mode: 0o644 });
	saveVoiceKeys(["a"], path);
	assert.equal(readFileSync(path, "utf8"), '[\n  "a"\n]\n');
	assert.equal(statSync(path).mode & 0o777, 0o600);
});

test("saving into a missing directory reports an error instead of throwing", () => {
	const dir = freshDir();
	const result = saveVoiceKeys(["a"], join(dir, "nope", "keys.json"));
	assert.equal(result.ok, false);
	if (!result.ok) assert.ok(result.error.length > 0);
});

test("a successful save leaves no temporary file behind", () => {
	const dir = freshDir();
	const path = join(dir, "keys.json");
	saveVoiceKeys(["a"], path);
	assert.deepEqual(readdirSync(dir), ["keys.json"]);
});

function probeSequence(verdicts: Record<string, KeyVerdict>, seen: string[] = []) {
	return async (key: string): Promise<KeyVerdict> => {
		seen.push(key);
		return verdicts[key] ?? "unknown";
	};
}

function saveRecorder(result: { ok: true } | { ok: false; error: string } = { ok: true }) {
	const saved: string[][] = [];
	return {
		saved,
		save: (keys: string[]) => {
			saved.push(keys);
			return result;
		},
	};
}

function input(overrides: Partial<ResolveKeysInput>): ResolveKeysInput {
	return {
		envKey: null,
		loadKeys: () => ({ keys: [] }),
		probe: probeSequence({}),
		save: () => ({ ok: true }),
		...overrides,
	};
}

test("a valid environment key is used without reading the file", async () => {
	let loads = 0;
	const result = await resolveVoiceKeys(
		input({
			envKey: "env-key",
			loadKeys: () => {
				loads += 1;
				return { keys: ["file-key"] };
			},
			probe: probeSequence({ "env-key": "valid" }),
		}),
	);
	assert.equal(result.source, "env");
	assert.equal(result.key, "env-key");
	assert.equal(result.fileRead, false);
	assert.deepEqual(result.remaining, []);
	assert.deepEqual(result.rejected, []);
	assert.equal(result.keysInFile, 0);
	assert.equal(loads, 0);
});

test("a rejected environment key falls through to the file", async () => {
	const recorder = saveRecorder();
	const result = await resolveVoiceKeys(
		input({
			envKey: "bad-env",
			loadKeys: () => ({ keys: ["file-key"] }),
			probe: probeSequence({ "bad-env": "rejected", "file-key": "valid" }),
			save: recorder.save,
		}),
	);
	assert.equal(result.source, "file");
	assert.equal(result.key, "file-key");
	assert.equal(result.envRejected, true);
	assert.equal(result.fileRead, true);
	assert.deepEqual(recorder.saved, []);
});

test("an unverifiable environment key aborts without reading the file", async () => {
	let loads = 0;
	const result = await resolveVoiceKeys(
		input({
			envKey: "flaky-env",
			loadKeys: () => {
				loads += 1;
				return { keys: ["file-key"] };
			},
			probe: probeSequence({ "flaky-env": "unknown" }),
		}),
	);
	assert.equal(result.source, "none");
	assert.equal(result.error, "could not verify DEEPGRAM_API_KEY — Deepgram unreachable");
	assert.equal(result.fileRead, false);
	assert.equal(loads, 0);
});

test("with no environment key the file flow is unchanged", async () => {
	const recorder = saveRecorder();
	const result = await resolveVoiceKeys(
		input({
			loadKeys: () => ({ keys: ["a", "b"] }),
			probe: probeSequence({ a: "valid", b: "valid" }),
			save: recorder.save,
		}),
	);
	assert.equal(result.source, "file");
	assert.equal(result.key, "a");
	assert.equal(result.envRejected, false);
	assert.deepEqual(result.rejected, []);
	assert.equal(result.saveAttempted, false);
	assert.equal(result.keysInFile, 2);
	assert.deepEqual(recorder.saved, []);
});

test("a rejected file key is removed with its position and the file saved once", async () => {
	const recorder = saveRecorder();
	const result = await resolveVoiceKeys(
		input({
			loadKeys: () => ({ keys: ["bad", "good"] }),
			probe: probeSequence({ bad: "rejected", good: "valid" }),
			save: recorder.save,
		}),
	);
	assert.equal(result.key, "good");
	assert.deepEqual(result.remaining, ["good"]);
	assert.deepEqual(result.rejected, [{ position: 1, key: "bad" }]);
	assert.equal(result.saveAttempted, true);
	assert.equal(result.saveError, null);
	assert.equal(result.keysInFile, 1);
	assert.deepEqual(recorder.saved, [["good"]]);
});

test("an all-rejected file is saved as empty and yields no key", async () => {
	const recorder = saveRecorder();
	const result = await resolveVoiceKeys(
		input({
			loadKeys: () => ({ keys: ["a", "b"] }),
			probe: probeSequence({ a: "rejected", b: "rejected" }),
			save: recorder.save,
		}),
	);
	assert.equal(result.source, "none");
	assert.equal(result.key, null);
	assert.equal(result.error, null);
	assert.equal(result.keysInFile, 0);
	assert.deepEqual(recorder.saved, [[]]);
});

test("a failed save keeps the loaded count and still yields the key", async () => {
	const recorder = saveRecorder({ ok: false, error: "could not write keys" });
	const result = await resolveVoiceKeys(
		input({
			loadKeys: () => ({ keys: ["bad", "good"] }),
			probe: probeSequence({ bad: "rejected", good: "valid" }),
			save: recorder.save,
		}),
	);
	assert.equal(result.key, "good");
	assert.equal(result.saveAttempted, true);
	assert.equal(result.saveError, "could not write keys");
	assert.equal(result.keysInFile, 2);
});

test("an unverifiable file key changes nothing and saves nothing", async () => {
	const recorder = saveRecorder();
	const result = await resolveVoiceKeys(
		input({
			loadKeys: () => ({ keys: ["bad", "flaky"] }),
			probe: probeSequence({ bad: "rejected", flaky: "unknown" }),
			save: recorder.save,
		}),
	);
	assert.equal(result.key, null);
	assert.equal(result.error, "could not verify keys — Deepgram unreachable");
	assert.deepEqual(result.rejected, [{ position: 1, key: "bad" }]);
	assert.equal(result.saveAttempted, false);
	assert.equal(result.keysInFile, 2);
	assert.deepEqual(recorder.saved, []);
});

test("an empty file is not probed and never saved", async () => {
	const seen: string[] = [];
	const recorder = saveRecorder();
	const result = await resolveVoiceKeys(
		input({
			loadKeys: () => ({ keys: [] }),
			probe: probeSequence({}, seen),
			save: recorder.save,
		}),
	);
	assert.deepEqual(seen, []);
	assert.equal(result.key, null);
	assert.equal(result.fileRead, true);
	assert.equal(result.keysInFile, 0);
	assert.deepEqual(recorder.saved, []);
});

test("a keys-file load error is passed through", async () => {
	const result = await resolveVoiceKeys(input({ loadKeys: () => ({ keys: [], error: "bad" }) }));
	assert.equal(result.loadError, "bad");
	assert.equal(result.keysInFile, 0);
});
