/**
 * The single status row: `{glyph} | {mode} | {label} | {meter}`. Pure text, so
 * the colours are injected instead of reaching into the TUI theme.
 */

import type { VoiceMode } from "../policy.ts";
import type { VoiceState } from "../state.ts";

/** Nerd-font glyphs: a steady "voice" mark and a filled dot for activity. */
const GLYPH_IDLE = "\ueabc";
const GLYPH_ACTIVE = "\uf111";

export interface StatusPalette {
	recording(text: string): string;
	speaking(text: string): string;
	muted(text: string): string;
}

/** `meter` is pre-rendered and ignored by the states that have nothing to show. */
export function formatStatus(
	state: VoiceState,
	mode: VoiceMode,
	meter: string,
	palette: StatusPalette,
): string | undefined {
	const pipe = palette.muted(" | ");
	const modeField = palette.muted(mode);
	const row = (glyph: string, label: string, tail: string): string =>
		`${glyph}${pipe}${modeField}${pipe}${label}${tail === "" ? "" : `${pipe}${tail}`}`;

	switch (state) {
		case "off":
			return undefined;
		case "armed":
			return row(GLYPH_IDLE, "voice enabled", "");
		case "listening":
			return row(palette.recording(GLYPH_ACTIVE), "listening…", meter);
		case "finalizing":
			return row(GLYPH_IDLE, "finalizing…", meter);
		case "speaking":
			return row(palette.speaking(GLYPH_ACTIVE), "speaking…", meter);
	}
}

/** What `/voice status` could establish about the Deepgram key without using it. */
export type KeyStatusReport =
	| { kind: "in-use" }
	| { kind: "env" }
	| { kind: "ready"; keysInFile: number; removed: number; envRejected: boolean }
	| { kind: "none"; envRejected: boolean }
	| { kind: "unverified" };

/** One line for `/voice status`; em dashes, matching the extension's notices. */
export function formatVoiceStatusLine(
	state: VoiceState,
	mode: VoiceMode,
	key: KeyStatusReport,
	keysPath: string,
): string {
	const head = `voice-mode: ${state} (${mode})`;
	switch (key.kind) {
		case "in-use":
			return `${head} — key: in use`;
		case "env":
			return `${head} — key: env`;
		case "ready":
			if (key.removed > 0) {
				return `${head} — key: ready (${key.removed} rejected key${key.removed === 1 ? "" : "s"} removed)`;
			}
			if (key.envRejected) return `${head} — key: env rejected — file: ${key.keysInFile}`;
			return `${head} — key: ready (${key.keysInFile} in file)`;
		case "none":
			if (key.envRejected) {
				return `${head} — no usable key (DEEPGRAM_API_KEY rejected) — see ${keysPath}`;
			}
			return `${head} — no usable key — see ${keysPath}`;
		case "unverified":
			return `${head} — key unverified — Deepgram unreachable`;
	}
}
