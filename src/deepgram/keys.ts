/**
 * Deepgram API keys. The environment key is preferred; the rotating file is the
 * fallback, kept in its own file so it can be rewritten without ever touching
 * the hand-written config. The file is a bare JSON array of strings, in the
 * order they are tried.
 */

import { existsSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { getAgentDir } from "@earendil-works/pi-coding-agent";
import type { KeyVerdict } from "./key-probe.ts";

export interface VoiceKeysLoadResult {
	keys: string[];
	error?: string;
}

export type VoiceKeysSaveResult = { ok: true } | { ok: false; error: string };

/** Injected in tests; the real caller passes `probeKey` with its options. */
export type KeyProbe = (key: string) => Promise<KeyVerdict>;

export type KeyLoader = () => VoiceKeysLoadResult;

export type KeySaver = (keys: string[]) => VoiceKeysSaveResult;

/** Everything one key resolution needs: the environment key and the file access. */
export interface ResolveKeysInput {
	/** The trimmed environment key, or null when it is unset or empty. */
	envKey: string | null;
	loadKeys: KeyLoader;
	probe: KeyProbe;
	save: KeySaver;
}

/** The outcome of one key resolution, shared by turn-on and `/voice status`. */
export interface KeyResolution {
	source: "env" | "file" | "none";
	key: string | null;
	/** Keys still worth trying, after any removal; includes the accepted one. */
	remaining: string[];
	/** Keys Deepgram definitely rejected, with their 1-based file position. */
	rejected: { position: number; key: string }[];
	/** Non-null when probing had to stop before a key was accepted. */
	error: string | null;
	/** Whether the environment key was probed and rejected. */
	envRejected: boolean;
	/** Whether the keys file was read for this resolution. */
	fileRead: boolean;
	/** Non-null when the keys file could not be parsed or had bad entries. */
	loadError: string | null;
	/** Whether this resolution tried to rewrite the keys file. */
	saveAttempted: boolean;
	saveError: string | null;
	/** How many keys the file holds after this resolution. */
	keysInFile: number;
}

function describe(err: unknown): string {
	return err instanceof Error ? err.message : String(err);
}

/** Resolved at call time so `--agent-dir` / `PI_CODING_AGENT_DIR` are honoured. */
export function voiceKeysPath(): string {
	return join(getAgentDir(), "voice-mode-keys.json");
}

/**
 * Read the keys file. Each dropped entry is reported by index so the user can
 * find it; the keys themselves never appear in an error message.
 */
export function loadVoiceKeys(path: string = voiceKeysPath()): VoiceKeysLoadResult {
	if (!existsSync(path)) return { keys: [] };

	let raw: unknown;
	try {
		raw = JSON.parse(readFileSync(path, "utf8"));
	} catch (err) {
		return { keys: [], error: `invalid JSON: ${describe(err)}` };
	}

	if (!Array.isArray(raw)) return { keys: [], error: "expected a JSON array of strings" };

	const keys: string[] = [];
	const errors: string[] = [];
	raw.forEach((entry: unknown, i: number) => {
		const value = typeof entry === "string" ? entry.trim() : "";
		if (value === "") errors.push(`keys[${i}] must be a non-empty string`);
		else keys.push(value);
	});

	return errors.length > 0 ? { keys, error: errors.join("; ") } : { keys };
}

/**
 * Rewrite the keys file atomically and mode 0600. An empty list is written as
 * `[]` rather than deleting the file, so the user always has a place to paste
 * a key into.
 */
export function saveVoiceKeys(keys: string[], path: string = voiceKeysPath()): VoiceKeysSaveResult {
	const temp = `${path}.${process.pid}.tmp`;
	try {
		writeFileSync(temp, `${JSON.stringify(keys, null, 2)}\n`, { mode: 0o600 });
		renameSync(temp, path);
	} catch (err) {
		return { ok: false, error: `could not write ${path}: ${describe(err)}` };
	}
	return { ok: true };
}

/**
 * Resolve one usable key: probe the environment key first, then walk the file in
 * order. Only a definite rejection removes a key; a network failure or an
 * ambiguous status aborts, because a transient error must never cost the user a
 * good key. A rejection is persisted only after a completed walk.
 */
export async function resolveVoiceKeys(input: ResolveKeysInput): Promise<KeyResolution> {
	const base: KeyResolution = {
		source: "none",
		key: null,
		remaining: [],
		rejected: [],
		error: null,
		envRejected: false,
		fileRead: false,
		loadError: null,
		saveAttempted: false,
		saveError: null,
		keysInFile: 0,
	};

	const envKey = input.envKey?.trim() ?? "";
	if (envKey !== "") {
		const verdict = await input.probe(envKey);
		if (verdict === "valid") {
			return { ...base, source: "env", key: envKey };
		}
		if (verdict === "unknown") {
			return {
				...base,
				error: "could not verify DEEPGRAM_API_KEY — Deepgram unreachable",
			};
		}
		base.envRejected = true;
	}

	const loaded = input.loadKeys();
	base.fileRead = true;
	base.loadError = loaded.error ?? null;

	const rejected: { position: number; key: string }[] = [];
	let accepted: string | null = null;

	for (let i = 0; i < loaded.keys.length; i++) {
		const key = loaded.keys[i];
		const verdict = await input.probe(key);
		if (verdict === "valid") {
			accepted = key;
			break;
		}
		if (verdict === "rejected") {
			rejected.push({ position: i + 1, key });
			continue;
		}
		// Unverifiable: abort the walk without removing anything it cannot account for.
		return {
			...base,
			rejected,
			error: "could not verify keys — Deepgram unreachable",
			keysInFile: loaded.keys.length,
		};
	}

	const rejectedValues = new Set(rejected.map((entry) => entry.key));
	const remaining = loaded.keys.filter((key) => !rejectedValues.has(key));

	let saveAttempted = false;
	let saveError: string | null = null;
	if (rejected.length > 0) {
		saveAttempted = true;
		const result = input.save(remaining);
		if (!result.ok) saveError = result.error;
	}
	const saved = saveAttempted && saveError === null;

	return {
		...base,
		source: accepted === null ? "none" : "file",
		key: accepted,
		remaining,
		rejected,
		saveAttempted,
		saveError,
		keysInFile: saved ? remaining.length : loaded.keys.length,
	};
}
