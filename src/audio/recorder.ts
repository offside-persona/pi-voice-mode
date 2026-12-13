import { spawn } from "node:child_process";
import type { AudioCommand } from "../config/schema.ts";

export interface Recorder {
	kill(): void;
	onData(cb: (chunk: Buffer) => void): void;
	onError(cb: (message: string) => void): void;
	onExit(cb: (code: number | null) => void): void;
}

/**
 * Spawn the configured capture command as raw 16-bit PCM on stdout. The caller
 * owns teardown via `kill()`.
 */
export function startRecorder(spec: AudioCommand): Recorder {
	const proc = spawn(spec.command, [...spec.args], {
		stdio: ["ignore", "pipe", "pipe"],
	});

	return {
		kill(): void {
			try {
				proc.kill("SIGTERM");
			} catch {
				// Already dead.
			}
		},

		onData(cb: (chunk: Buffer) => void): void {
			proc.stdout.on("data", (chunk: Buffer) => cb(chunk));
		},

		onError(cb: (message: string) => void): void {
			proc.on("error", (err: NodeJS.ErrnoException) => {
				cb(err.code === "ENOENT" ? `${spec.command} not found in PATH` : err.message);
			});
		},

		onExit(cb: (code: number | null) => void): void {
			proc.on("exit", (code) => cb(code));
		},
	};
}
