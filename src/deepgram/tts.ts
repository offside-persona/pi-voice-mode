/**
 * Deepgram streaming TTS: one socket per chunk of text.
 *
 * The socket carries `Speak` + `Flush` on open, streams binary PCM frames, and
 * ends the turn with `SpeechMetadata` — the point at which all audio for the
 * chunk has been sent. On `/v2/speak`, `Flushed` only confirms that the text
 * buffer was flushed; the remaining audio frames follow it.
 */

import type { TtsConfig } from "../config/schema.ts";
import { ttsUrl } from "./endpoints.ts";

/** Everything a session needs to open: the base URL and the voice settings. */
export interface TtsOptions {
	baseUrl: string;
	tts: TtsConfig;
}

export interface TtsHandlers {
	onAudio(chunk: Buffer): void;
	onError(message: string): void;
	onDone(): void;
}

/** The slice of the Node `WebSocket` API this module drives; swappable in tests. */
export interface TtsSocket {
	binaryType: string;
	readonly readyState: number;
	send(data: string): void;
	close(): void;
	onopen: (() => void) | null;
	onmessage: ((event: { data: unknown }) => void) | null;
	onerror: (() => void) | null;
	onclose: (() => void) | null;
}

export interface TtsSession {
	close(): void;
}

export type TtsSocketFactory = (url: string, protocols: string[]) => TtsSocket;

/**
 * Synthesize `text` and stream the audio to `handlers`. The caller owns the
 * teardown: `onDone` means the socket was closed and the audio is complete.
 */
export function openTts(
	apiKey: string,
	text: string,
	handlers: TtsHandlers,
	options: TtsOptions,
	makeSocket?: TtsSocketFactory,
): TtsSession {
	const url = ttsUrl(options.baseUrl, options.tts);
	const stallMessage = `no audio from Deepgram within ${String(options.tts.stallTimeout / 1000)} s`;
	const socket = makeSocket
		? makeSocket(url, ["token", apiKey])
		: (new WebSocket(url, ["token", apiKey]) as unknown as TtsSocket);
	socket.binaryType = "arraybuffer";

	let finished = false;
	let closedByUs = false;
	let failed = false;
	/**
	 * A stall watchdog, not a deadline: every audio frame re-arms it, so a long
	 * chunk plays to the end and only a socket that has genuinely gone quiet is
	 * cut off. `Flushed` is a control frame, so it does not count.
	 */
	let stallTimer: NodeJS.Timeout | null = null;

	const clearStallTimer = (): void => {
		if (stallTimer) {
			clearTimeout(stallTimer);
			stallTimer = null;
		}
	};

	const armStallTimer = (): void => {
		clearStallTimer();
		stallTimer = setTimeout(() => fail(stallMessage), options.tts.stallTimeout);
	};

	const fail = (message: string): void => {
		clearStallTimer();
		if (finished || closedByUs || failed) return;
		failed = true;
		handlers.onError(message);
	};

	socket.onopen = (): void => {
		if (finished || closedByUs) return;
		socket.send(JSON.stringify({ type: "Speak", text }));
		socket.send(JSON.stringify({ type: "Flush" }));
	};

	socket.onmessage = (event: { data: unknown }): void => {
		if (finished || closedByUs) return;
		const data = event.data;

		if (typeof data === "string") {
			let parsed: { type?: unknown };
			try {
				parsed = JSON.parse(data) as { type?: unknown };
			} catch {
				return;
			}
			// `Flushed` is not the end of the audio on /v2/speak: it marks the text
			// buffer as flushed, and the rest of the turn's audio follows it.
			// `SpeechMetadata` is sent after every audio frame of the turn, so it is
			// the only safe signal to close the socket and end playback.
			if (parsed.type === "SpeechMetadata") {
				finished = true;
				clearStallTimer();
				socket.close();
				handlers.onDone();
			}
			return;
		}

		const buffer = Buffer.isBuffer(data) ? data : Buffer.from(data as ArrayBuffer);
		if (buffer.length === 0) return;
		armStallTimer();
		handlers.onAudio(buffer);
	};

	socket.onerror = (): void => {
		fail("Deepgram speech socket error");
	};

	socket.onclose = (): void => {
		fail("Deepgram speech socket closed early");
	};

	armStallTimer();

	return {
		close(): void {
			closedByUs = true;
			clearStallTimer();
			try {
				socket.close();
			} catch {
				// Closing a dead socket is not an error.
			}
		},
	};
}
