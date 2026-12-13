import { createPcmQueue } from "../audio/pcm-queue.ts";
import type { SttConfig } from "../config/schema.ts";
import { sttUrl } from "./endpoints.ts";

export interface SttSession {
	sendAudio(chunk: Buffer): void;
	close(): void;
}

export interface SttHandlers {
	onOpen?(): void;
	onInterim(text: string): void;
	onFinal(text: string): void;
	onError(message: string): void;
	onClose(): void;
}

/** Everything a session needs to open: where, how, and how much to buffer. */
export interface SttOptions {
	baseUrl: string;
	stt: SttConfig;
	prebufferBytes: number;
}

interface ResultsFrame {
	type?: string;
	is_final?: boolean;
	channel?: { alternatives?: { transcript?: string }[] };
}

/**
 * Open a streaming Deepgram session. Audio that arrives before the socket is
 * ready is buffered (bounded) and flushed in order on open; audio arriving
 * while the socket is closing or closed is dropped.
 *
 * Auth uses the `["token", apiKey]` subprotocol, which works with the Node
 * built-in WebSocket and needs no SDK.
 */
export function openStt(apiKey: string, handlers: SttHandlers, options: SttOptions): SttSession {
	const prebuffer = createPcmQueue(options.prebufferBytes);
	const ws = new WebSocket(sttUrl(options.baseUrl, options.stt), ["token", apiKey]);
	let ready = false;
	/** Set once we close the socket ourselves, so a handshake abort is not reported as a failure. */
	let closedByUs = false;

	ws.addEventListener("open", () => {
		ready = true;
		const pending = prebuffer.flush();
		if (pending && ws.readyState === WebSocket.OPEN) ws.send(pending);
		handlers.onOpen?.();
	});

	ws.addEventListener("message", (event: MessageEvent) => {
		let frame: ResultsFrame;
		try {
			frame = JSON.parse(String(event.data)) as ResultsFrame;
		} catch {
			return; // Non-JSON frames are not ours.
		}
		if (frame.type !== "Results") return; // Metadata and other frames carry no transcript.
		const transcript = frame.channel?.alternatives?.[0]?.transcript;
		if (typeof transcript !== "string" || transcript.length === 0) return;
		if (frame.is_final === true) handlers.onFinal(transcript);
		else if (frame.is_final === false) handlers.onInterim(transcript);
	});

	ws.addEventListener("error", () => {
		// A close() we initiated (e.g. aborting a half-open handshake) is not an error.
		if (closedByUs) return;
		handlers.onError("Deepgram WebSocket error");
	});

	ws.addEventListener("close", () => {
		// Still reported after an intentional close: this is the signal that
		// Deepgram has drained and the transcript is complete.
		handlers.onClose();
	});

	return {
		sendAudio(chunk: Buffer): void {
			if (!ready) {
				if (ws.readyState === WebSocket.CONNECTING) prebuffer.push(chunk);
				return; // CLOSING / CLOSED: drop.
			}
			if (ws.readyState !== WebSocket.OPEN) return;
			ws.send(chunk);
		},

		close(): void {
			closedByUs = true;
			ready = false;
			if (ws.readyState === WebSocket.OPEN) {
				try {
					ws.send(JSON.stringify({ type: "CloseStream" }));
				} catch {
					// Fall through to close().
				}
			}
			try {
				ws.close();
			} catch {
				// Already closed.
			}
		},
	};
}
