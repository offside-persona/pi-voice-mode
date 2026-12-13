/**
 * The opt-in debug log. Append-only: one ISO-timestamped line per call, and a
 * write failure is swallowed so logging can never break voice mode.
 */

import { appendFileSync } from "node:fs";

export type DebugLog = (message: string) => void;

/** Build a logger that writes only when `enabled`, appending to `path`. */
export function createDebugLog(enabled: boolean, path: string): DebugLog {
	return (message: string): void => {
		if (!enabled) return;
		try {
			appendFileSync(path, `${new Date().toISOString()} ${message}\n`);
		} catch {
			// Logging must never break voice mode.
		}
	};
}
