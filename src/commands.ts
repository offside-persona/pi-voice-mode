/**
 * `/voice` argument parsing and autocomplete, kept pure so the command grammar
 * is provable without a TUI.
 */

import type { VoiceMode } from "./policy.ts";

export type VoiceCommand =
	{ kind: "on" } | { kind: "off" } | { kind: "status" } | { kind: "mode"; mode: VoiceMode | null };

export const VOICE_MODES: readonly VoiceMode[] = ["s2t", "t2s", "s2s"];

export interface VoiceCommandCompletion {
	value: string;
	label: string;
	description?: string;
}

const SUBCOMMANDS: VoiceCommandCompletion[] = [
	{ value: "on", label: "on", description: "turn voice mode on" },
	{ value: "off", label: "off", description: "turn voice mode off" },
	{ value: "status", label: "status", description: "show state and key status" },
	{ value: "mode", label: "mode", description: "show or change the voice mode" },
];

const MODE_DESCRIPTIONS: Record<VoiceMode, string> = {
	s2t: "speech to text",
	t2s: "text to speech",
	s2s: "speech to speech",
};

function isMode(value: string): value is VoiceMode {
	return (VOICE_MODES as readonly string[]).includes(value);
}

export function parseVoiceCommand(args: string): VoiceCommand | null {
	const trimmed = args.trim();
	if (trimmed === "" || trimmed === "on") return { kind: "on" };
	if (trimmed === "off") return { kind: "off" };
	if (trimmed === "status") return { kind: "status" };
	if (trimmed === "mode") return { kind: "mode", mode: null };
	if (trimmed.startsWith("mode ")) {
		const mode = trimmed.slice("mode ".length).trim();
		if (isMode(mode)) return { kind: "mode", mode };
	}
	return null;
}

function modeCompletions(partial: string): VoiceCommandCompletion[] {
	return VOICE_MODES.filter((mode) => mode.startsWith(partial)).map((mode) => ({
		value: `mode ${mode}`,
		label: mode,
		description: MODE_DESCRIPTIONS[mode],
	}));
}

export function voiceCommandCompletions(prefix: string): VoiceCommandCompletion[] | null {
	if (prefix === "mode") return modeCompletions("");
	if (prefix.startsWith("mode ")) {
		const rest = prefix.slice("mode ".length);
		// A trailing space completes the token, so there is nothing left to suggest.
		if (rest !== "" && rest.trimEnd() !== rest) return null;
		const partial = rest.trimStart();
		if (partial.includes(" ")) return null;
		return modeCompletions(partial);
	}
	// Whitespace after anything else means the argument is finished.
	if (/\s/.test(prefix)) return null;
	return SUBCOMMANDS.filter((item) => item.value.startsWith(prefix));
}
