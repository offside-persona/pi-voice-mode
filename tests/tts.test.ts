import assert from "node:assert/strict";
import test, { mock } from "node:test";
import { DEFAULT_VOICE_CONFIG } from "../src/config/schema.ts";
import { openTts, type TtsHandlers, type TtsSocket } from "../src/deepgram/tts.ts";

const OPTIONS = { baseUrl: DEFAULT_VOICE_CONFIG.deepgram.baseUrl, tts: DEFAULT_VOICE_CONFIG.tts };
const DEFAULT_TTS = OPTIONS.tts;

interface FakeSocket extends TtsSocket {
	sent: unknown[];
	closeCalls: number;
}

function createFake(): FakeSocket {
	const fake: FakeSocket = {
		binaryType: "blob",
		readyState: 1,
		sent: [],
		closeCalls: 0,
		onopen: null,
		onmessage: null,
		onerror: null,
		onclose: null,
		send(data: string) {
			fake.sent.push(JSON.parse(data));
		},
		close() {
			fake.closeCalls += 1;
		},
	};
	return fake;
}

interface Collected {
	audio: Buffer[];
	errors: string[];
	done: number;
}

function createHandlers(): { handlers: TtsHandlers; collected: Collected } {
	const collected: Collected = { audio: [], errors: [], done: 0 };
	const handlers: TtsHandlers = {
		onAudio(chunk: Buffer) {
			collected.audio.push(chunk);
		},
		onError(message: string) {
			collected.errors.push(message);
		},
		onDone() {
			collected.done += 1;
		},
	};
	return { handlers, collected };
}

test("speak and flush are sent in order when the socket opens", () => {
	const fake = createFake();
	const { handlers, collected } = createHandlers();
	openTts("key", "hello", handlers, OPTIONS, () => fake);
	fake.onopen?.();
	assert.deepEqual(fake.sent, [{ type: "Speak", text: "hello" }, { type: "Flush" }]);
	assert.equal(fake.binaryType, "arraybuffer");
	assert.deepEqual(collected.audio, []);
	assert.deepEqual(collected.errors, []);
	assert.equal(collected.done, 0);
});

test("array buffer and buffer frames both become audio chunks", () => {
	const fake = createFake();
	const { handlers, collected } = createHandlers();
	openTts("key", "hello", handlers, OPTIONS, () => fake);
	fake.onopen?.();
	fake.onmessage?.({ data: new Uint8Array([1, 2, 3]).buffer });
	fake.onmessage?.({ data: Buffer.from([4]) });
	assert.deepEqual(collected.audio, [Buffer.from([1, 2, 3]), Buffer.from([4])]);
});

test("flushed does not end the turn and later audio still arrives", () => {
	const fake = createFake();
	const { handlers, collected } = createHandlers();
	openTts("key", "hello", handlers, OPTIONS, () => fake);
	fake.onopen?.();
	fake.onmessage?.({ data: JSON.stringify({ type: "Flushed", speech_id: "dg_sp_1" }) });
	fake.onmessage?.({ data: new Uint8Array([7, 8]).buffer });
	assert.deepEqual(collected.audio, [Buffer.from([7, 8])]);
	assert.equal(collected.done, 0);
	assert.equal(fake.closeCalls, 0);
});

test("speech metadata closes the socket and reports done once", () => {
	const fake = createFake();
	const { handlers, collected } = createHandlers();
	openTts("key", "hello", handlers, OPTIONS, () => fake);
	fake.onopen?.();
	fake.onmessage?.({ data: JSON.stringify({ type: "Flushed", speech_id: "dg_sp_1" }) });
	fake.onmessage?.({
		data: JSON.stringify({ type: "SpeechMetadata", speech_id: "dg_sp_1", audio_duration_ms: 900 }),
	});
	fake.onmessage?.({ data: JSON.stringify({ type: "SpeechMetadata", speech_id: "dg_sp_1" }) });
	assert.equal(collected.done, 1);
	assert.equal(fake.closeCalls, 1);
});

test("connected, warnings and junk are ignored", () => {
	const fake = createFake();
	const { handlers, collected } = createHandlers();
	openTts("key", "hello", handlers, OPTIONS, () => fake);
	fake.onopen?.();
	fake.onmessage?.({ data: JSON.stringify({ type: "Connected", model_name: "flux-rufus-en" }) });
	fake.onmessage?.({ data: JSON.stringify({ type: "SpeechStarted", speech_id: "dg_sp_1" }) });
	fake.onmessage?.({ data: JSON.stringify({ type: "Warning", description: "x", code: "y" }) });
	fake.onmessage?.({ data: "not json" });
	fake.onmessage?.({ data: new Uint8Array(0).buffer });
	assert.deepEqual(collected.audio, []);
	assert.deepEqual(collected.errors, []);
	assert.equal(collected.done, 0);
	assert.equal(fake.closeCalls, 0);
});

test("an early close reports one error", () => {
	const fake = createFake();
	const { handlers, collected } = createHandlers();
	openTts("key", "hello", handlers, OPTIONS, () => fake);
	fake.onopen?.();
	fake.onclose?.();
	fake.onerror?.();
	fake.onclose?.();
	assert.deepEqual(collected.errors, ["Deepgram speech socket closed early"]);
});

test("closing from the caller suppresses later callbacks", () => {
	const fake = createFake();
	const { handlers, collected } = createHandlers();
	const session = openTts("key", "hello", handlers, OPTIONS, () => fake);
	fake.onopen?.();
	session.close();
	fake.onerror?.();
	fake.onmessage?.({ data: JSON.stringify({ type: "SpeechMetadata", speech_id: "dg_sp_1" }) });
	fake.onclose?.();
	assert.deepEqual(collected.audio, []);
	assert.deepEqual(collected.errors, []);
	assert.equal(collected.done, 0);
	assert.equal(fake.sent.length, 2);
});

test("the socket gets the url and the key as the token subprotocol", () => {
	const calls: { url: string; protocols: string[] }[] = [];
	const fake = createFake();
	const { handlers } = createHandlers();
	openTts(
		"dg-secret",
		"hello",
		handlers,
		{
			baseUrl: DEFAULT_VOICE_CONFIG.deepgram.baseUrl,
			tts: { ...DEFAULT_TTS, model: "flux-asteria-en", speed: 0.5, expressivity: 2 },
		},
		(url, protocols) => {
			calls.push({ url, protocols });
			return fake;
		},
	);
	assert.deepEqual(calls, [
		{
			url: "wss://api.deepgram.com/v2/speak?model=flux-asteria-en&speed=0.5&expressivity=2&encoding=linear16&sample_rate=24000",
			protocols: ["token", "dg-secret"],
		},
	]);
});

function withTimers(run: () => void): void {
	mock.timers.enable({ apis: ["setTimeout"] });
	try {
		run();
	} finally {
		mock.timers.reset();
	}
}

test("audio keeps a long chunk alive past the stall timeout", () => {
	withTimers(() => {
		const fake = createFake();
		const { handlers, collected } = createHandlers();
		openTts("key", "hello", handlers, OPTIONS, () => fake);
		fake.onopen?.();
		for (let i = 0; i < 4; i++) {
			fake.onmessage?.({ data: new Uint8Array([1, 2]).buffer });
			mock.timers.tick(19000);
		}
		assert.deepEqual(collected.errors, []);
		assert.equal(collected.audio.length, 4);
	});
});

test("a socket that never sends audio fails once, after the stall timeout", () => {
	withTimers(() => {
		const fake = createFake();
		const { handlers, collected } = createHandlers();
		openTts("key", "hello", handlers, OPTIONS, () => fake);
		fake.onopen?.();
		mock.timers.tick(19999);
		assert.deepEqual(collected.errors, []);
		mock.timers.tick(1);
		assert.deepEqual(collected.errors, ["no audio from Deepgram within 20 s"]);
	});
});

test("the stall message follows the configured timeout", () => {
	withTimers(() => {
		const fake = createFake();
		const { handlers, collected } = createHandlers();
		openTts(
			"key",
			"hello",
			handlers,
			{
				baseUrl: DEFAULT_VOICE_CONFIG.deepgram.baseUrl,
				tts: { ...DEFAULT_TTS, stallTimeout: 1500 },
			},
			() => fake,
		);
		fake.onopen?.();
		mock.timers.tick(1500);
		assert.deepEqual(collected.errors, ["no audio from Deepgram within 1.5 s"]);
	});
});

test("control frames do not count as audio for the stall timeout", () => {
	withTimers(() => {
		const fake = createFake();
		const { handlers, collected } = createHandlers();
		openTts("key", "hello", handlers, OPTIONS, () => fake);
		fake.onopen?.();
		fake.onmessage?.({ data: JSON.stringify({ type: "Flushed", speech_id: "dg_sp_1" }) });
		mock.timers.tick(20000);
		assert.deepEqual(collected.errors, ["no audio from Deepgram within 20 s"]);
	});
});

test("the stall timeout is disarmed once speech metadata arrives", () => {
	withTimers(() => {
		const fake = createFake();
		const { handlers, collected } = createHandlers();
		openTts("key", "hello", handlers, OPTIONS, () => fake);
		fake.onopen?.();
		fake.onmessage?.({ data: new Uint8Array([1]).buffer });
		fake.onmessage?.({ data: JSON.stringify({ type: "SpeechMetadata", speech_id: "dg_sp_1" }) });
		mock.timers.tick(30000);
		assert.deepEqual(collected.errors, []);
		assert.equal(collected.done, 1);
	});
});

test("the stall timeout is disarmed when the caller closes", () => {
	withTimers(() => {
		const fake = createFake();
		const { handlers, collected } = createHandlers();
		const session = openTts("key", "hello", handlers, OPTIONS, () => fake);
		fake.onopen?.();
		session.close();
		mock.timers.tick(30000);
		assert.deepEqual(collected.errors, []);
		assert.equal(collected.done, 0);
	});
});
