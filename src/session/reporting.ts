/**
 * User-facing reporting: one warning per distinct message per session, and the
 * durable chat entries that record key rotation.
 */

import type {
	EntryRenderer,
	ExtensionAPI,
	ExtensionUIContext,
} from "@earendil-works/pi-coding-agent";
import { Box, Text } from "@earendil-works/pi-tui";

/** Custom entry type for durable key-rotation messages in the chat. */
export const KEY_EVENT_TYPE = "voice-mode-key-event";

export interface KeyEventData {
	message: string;
	level: "warning" | "error";
}

export interface Reporting {
	/** Notify once per distinct message per session; later repeats are dropped. */
	notifyOnce(
		ui: Pick<ExtensionUIContext, "notify">,
		message: string,
		level: "warning" | "error",
	): void;
	/** Append a durable chat entry recording a key event. */
	keyEvent(message: string, level: "warning" | "error"): void;
}

/** Build the reporters bound to this extension instance. */
export function createReporting(pi: Pick<ExtensionAPI, "appendEntry">): Reporting {
	const reported = new Set<string>();
	return {
		notifyOnce(
			ui: Pick<ExtensionUIContext, "notify">,
			message: string,
			level: "warning" | "error",
		): void {
			if (reported.has(message)) return;
			reported.add(message);
			ui.notify(message, level);
		},
		keyEvent(message: string, level: "warning" | "error"): void {
			pi.appendEntry(KEY_EVENT_TYPE, { message, level });
		},
	};
}

/** Render a key-event entry as a coloured box in the chat transcript. */
export function createKeyEventRenderer(): EntryRenderer {
	return (entry, _options, theme) => {
		const data = entry.data as KeyEventData | undefined;
		const message = data?.message ?? "Voice-mode: key event";
		const level = data?.level === "error" ? "error" : "warning";
		const box = new Box(1, 0, (text) => theme.bg("customMessageBg", text));
		box.addChild(new Text(theme.fg(level, message)));
		return box;
	};
}
