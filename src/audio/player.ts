import { spawn } from "node:child_process";
import type { AudioCommand } from "../config/schema.ts";

export interface Player {
	write(chunk: Buffer): void;
	end(): void;
	kill(): void;
	onClose(cb: (code: number | null) => void): void;
	onError(cb: (message: string) => void): void;
}

/**
 * Spawn the configured playback command reading raw 16-bit PCM on stdin.
 * stderr and stdout are dropped so the player's terminal control codes never
 * reach the TUI. The caller owns teardown via `end()` (natural end) or `kill()`.
 */
export function startPlayer(spec: AudioCommand): Player {
	const proc = spawn(spec.command, [...spec.args], {
		stdio: ["pipe", "ignore", "ignore"],
	});

	const stdin = proc.stdin;
	/** The player is gone: further writes can only fail with EPIPE. */
	let dead = false;
	proc.on("close", () => {
		dead = true;
	});
	proc.on("error", () => {
		dead = true;
	});
	/**
	 * A write that was already in flight when ffplay exited completes with EPIPE
	 * on the stream rather than as a throw, so `guarded` cannot catch it; an
	 * unhandled 'error' event would abort pi. The child's close event drives the
	 * queue, so these errors are noise: swallow them.
	 */
	stdin?.on("error", () => {
		dead = true;
	});

	/** A broken pipe means ffplay is already gone; playback errors surface elsewhere. */
	const guarded = (fn: () => void): void => {
		try {
			fn();
		} catch {
			// Nothing to do: the process is dead and close/error already fired.
		}
	};

	return {
		write(chunk: Buffer): void {
			if (dead || !stdin?.writable) return;
			guarded(() => stdin.write(chunk));
		},

		end(): void {
			if (dead || !stdin?.writable) return;
			guarded(() => stdin.end());
		},

		kill(): void {
			guarded(() => proc.kill("SIGTERM"));
		},

		onClose(cb: (code: number | null) => void): void {
			proc.on("close", (code) => cb(code));
		},

		onError(cb: (message: string) => void): void {
			proc.on("error", (err: NodeJS.ErrnoException) => {
				cb(err.code === "ENOENT" ? `${spec.command} not found in PATH` : err.message);
			});
		},
	};
}
