/**
 * Reading `<agent dir>/voice-mode.json` once per session. The file is never
 * written by the extension; `schema.ts` owns the defaults and the validation.
 */

import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { getAgentDir } from "@earendil-works/pi-coding-agent";
import { defaultVoiceConfig, parseVoiceConfig, type VoiceConfig } from "./schema.ts";

/** A loaded config plus the parse or read error, if any. */
export interface VoiceConfigLoadResult {
	config: VoiceConfig;
	error?: string;
}

function describe(err: unknown): string {
	return err instanceof Error ? err.message : String(err);
}

/** Resolved at call time so `--agent-dir` / `PI_CODING_AGENT_DIR` are honoured. */
export function voiceConfigPath(): string {
	return join(getAgentDir(), "voice-mode.json");
}

/** Read and validate the config file; a missing file is the defaults. */
export function loadVoiceConfig(path: string = voiceConfigPath()): VoiceConfigLoadResult {
	if (!existsSync(path)) return { config: defaultVoiceConfig() };

	let raw: unknown;
	try {
		raw = JSON.parse(readFileSync(path, "utf8"));
	} catch (err) {
		return { config: defaultVoiceConfig(), error: `invalid JSON: ${describe(err)}` };
	}

	return parseVoiceConfig(raw);
}
