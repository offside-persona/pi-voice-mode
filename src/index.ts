/**
 * Voice mode — Deepgram streaming STT with a stop phrase.
 *
 * `alt+v` or `/voice` turns voice mode on. The mode comes from the config, or
 * from the session-only `/voice mode` override, and decides who talks to whom:
 * `s2s` listens and speaks, `s2t` only listens, `t2s` only speaks. Microphone audio streams to Deepgram and the live
 * transcript is rendered in the main editor. Saying the stop phrase ends the
 * utterance, strips the phrase, and sends the remaining text; saying the off
 * phrase turns voice mode off and leaves the text in the editor.
 *
 * The recorder and socket are torn down on send and re-armed when the agent
 * settles, so speech is never processed while the agent works. Replies to
 * voice-sent messages are spoken through Deepgram TTS and ffplay; the
 * microphone stays off for the whole agent turn and the whole playback.
 */

import type { ExtensionAPI, ExtensionContext } from "@earendil-works/pi-coding-agent";
import { marqueeLevels, rmsFromPcm16, rmsToBlock } from "./audio/meter.ts";
import { type Player, startPlayer } from "./audio/player.ts";
import { type Recorder, startRecorder } from "./audio/recorder.ts";
import { parseVoiceCommand, voiceCommandCompletions } from "./commands.ts";
import { loadVoiceConfig } from "./config/load.ts";
import { defaultVoiceConfig, type VoiceConfig } from "./config/schema.ts";
import {
	MARQUEE_SPEAKING_TICK_MS,
	MARQUEE_TICK_MS,
	METER_CELLS,
	METER_TICK_MS,
	STATUS_KEY,
	TOGGLE_SHORTCUT,
} from "./constants.ts";
import { authProbeUrl, sttUrl } from "./deepgram/endpoints.ts";
import { probeKey } from "./deepgram/key-probe.ts";
import {
	type KeyResolution,
	loadVoiceKeys,
	resolveVoiceKeys,
	saveVoiceKeys,
	voiceKeysPath,
} from "./deepgram/keys.ts";
import { openStt, type SttSession } from "./deepgram/stt.ts";
import { openTts, type TtsSession } from "./deepgram/tts.ts";
import {
	restingState,
	settleEvent,
	speaks,
	speaksReply,
	speechEndEvent,
	type VoiceMode,
} from "./policy.ts";
import { createDebugLog, type DebugLog } from "./session/log.ts";
import { createKeyEventRenderer, createReporting, KEY_EVENT_TYPE } from "./session/reporting.ts";
import { nextState, type VoiceState } from "./state.ts";
import { chunkText } from "./text/chunk.ts";
import { type AssistantMessageLike, assistantText, speakableText } from "./text/speakable.ts";
import { matchStopPhrase } from "./text/stop-word.ts";
import { committedText, composeEditorText } from "./text/transcript.ts";
import { formatStatus, formatVoiceStatusLine, type KeyStatusReport } from "./ui/status.ts";

export default function voiceModeExtension(pi: ExtensionAPI): void {
	let currentCtx: ExtensionContext | null = null;
	let state: VoiceState = "off";
	/** Invalidates late callbacks from a previous recorder/socket pair. */
	let audioGeneration = 0;
	/** Invalidates a turn-on whose key probe is still in flight. */
	let turnOnGeneration = 0;
	let recorder: Recorder | null = null;
	let socket: SttSession | null = null;
	/** Editor text present when listening started; prepended to the spoken message. */
	let editorBase = "";
	let finals: string[] = [];
	let interim = "";
	let stopRemainder = "";
	let meterTimer: NodeJS.Timeout | null = null;
	let marqueeTimer: NodeJS.Timeout | null = null;
	let marqueeFrame = 0;
	let meterRing: number[] = [];
	let currentLevel = 0;
	let finalizeTimer: NodeJS.Timeout | null = null;
	/** True once the stop phrase matched: further transcript callbacks are ignored. */
	let utteranceClosing = false;
	/** Config for the current arm; re-read at every turn-on. */
	let activeConfig: VoiceConfig = defaultVoiceConfig();
	/** The debug logger; a no-op until the config says otherwise. */
	let log: DebugLog = () => {};
	/** True from an accepted voice send until listening re-arms: only those turns are spoken. */
	let turnStartedByVoice = false;
	/** The agent settled while audio was still playing, so the re-arm waits for the audio. */
	let settledWhileSpeaking = false;
	/** The key the probe accepted; TTS reuses it and never re-reads the keys file. */
	let activeKey: string | null = null;
	/** The config is read once per extension instance; a mid-session edit needs `/reload`. */
	let configLoaded = false;
	let configError: string | undefined;
	/** `/voice mode` override for this session only; never written to the config. */
	let sessionMode: VoiceMode | null = null;
	let speechQueue: string[] = [];
	let ttsSession: TtsSession | null = null;
	let speaker: Player | null = null;

	const setStatus = (text: string | undefined): void => {
		currentCtx?.ui.setStatus(STATUS_KEY, text);
	};

	const renderEditor = (): void => {
		currentCtx?.ui.setEditorText(composeEditorText({ base: editorBase, finals, interim }));
	};

	const stopMeter = (): void => {
		if (meterTimer) {
			clearInterval(meterTimer);
			meterTimer = null;
		}
	};

	const stopMarquee = (): void => {
		if (marqueeTimer) {
			clearInterval(marqueeTimer);
			marqueeTimer = null;
		}
	};

	/** The cells to the right of the label: a live RMS ring or a synthetic band. */
	const meterText = (): string => {
		if (state === "listening") return meterRing.map(rmsToBlock).join("");
		if (state === "finalizing" || state === "speaking") {
			return marqueeLevels(marqueeFrame, METER_CELLS).map(rmsToBlock).join("");
		}
		return "";
	};

	/** The only writer of the status row; every state change ends here. */
	const renderStatus = (): void => {
		const ctx = currentCtx;
		if (!ctx) return;
		const theme = ctx.ui.theme;
		setStatus(
			formatStatus(state, effectiveMode(), meterText(), {
				recording: (text: string) => theme.fg("error", text),
				speaking: (text: string) => theme.fg("accent", text),
				muted: (text: string) => theme.fg("dim", text),
			}),
		);
	};

	/** Start the meter ticking. Each tick shifts the ring and samples currentLevel. */
	const startMeter = (): void => {
		stopMeter();
		meterRing = new Array<number>(METER_CELLS).fill(0);
		currentLevel = 0;
		renderStatus();
		meterTimer = setInterval(() => {
			meterRing.shift();
			meterRing.push(currentLevel);
			renderStatus();
		}, METER_TICK_MS);
	};

	/** A two-cell band sweeping the row; the only motion in states without audio. */
	const startMarquee = (intervalMs: number): void => {
		stopMarquee();
		marqueeFrame = 0;
		renderStatus();
		marqueeTimer = setInterval(() => {
			marqueeFrame += 1;
			renderStatus();
		}, intervalMs);
	};

	/** Kill the recorder, drop the socket and invalidate every callback of this session. */
	const teardownAudio = (): void => {
		stopMeter();
		stopMarquee();
		if (finalizeTimer) {
			clearTimeout(finalizeTimer);
			finalizeTimer = null;
		}
		if (recorder) {
			recorder.kill();
			recorder = null;
		}
		if (socket) {
			socket.close();
			socket = null;
		}
		audioGeneration += 1;
		log(`teardown → gen ${audioGeneration}`);
	};

	/**
	 * The only transition out of `speaking`: the queue is empty or the speech
	 * failed. Re-arms listening once the agent has settled; never touches `activeKey`.
	 */
	const finishSpeech = (): void => {
		log("speak done");
		speaker = null;
		ttsSession = null;
		speechQueue = [];
		const event = speechEndEvent(effectiveMode(), settledWhileSpeaking);
		settledWhileSpeaking = false;
		state = nextState(state, event);
		stopMarquee();
		if (state === "listening" && currentCtx) {
			turnStartedByVoice = false;
			startListening(currentCtx);
			return;
		}
		renderStatus();
	};

	/** Kill playback and the socket and invalidate every callback of this speech. */
	const teardownSpeech = (): void => {
		try {
			speaker?.kill();
		} catch {
			// Already gone.
		}
		try {
			ttsSession?.close();
		} catch {
			// Already closed.
		}
		speaker = null;
		ttsSession = null;
		speechQueue = [];
		audioGeneration += 1;
	};

	/** Speech failure never disables voice mode: notify, drop the queue, carry on. */
	const failSpeech = (message: string): void => {
		log(`speech failed: ${message}`);
		currentCtx?.ui.notify(`voice-mode: speech failed — ${message}`, "warning");
		teardownSpeech();
		finishSpeech();
	};

	/** Start the next queued chunk: fresh socket, fresh player, fresh flush timer. */
	const playNextChunk = (): void => {
		if (state !== "speaking") return;
		const chunk = speechQueue.shift();
		if (chunk === undefined) {
			finishSpeech();
			return;
		}
		log(`speak chunk ${chunk.length} chars`);

		// TTS reuses the key the probe accepted; it never re-reads the keys file.
		const apiKey = activeKey ?? "";
		if (apiKey === "") {
			failSpeech("no usable Deepgram API key");
			return;
		}

		const myGen = audioGeneration;
		const localSpeaker = startPlayer(activeConfig.audio.playback);
		speaker = localSpeaker;

		localSpeaker.onError((message: string) => {
			if (myGen !== audioGeneration) return;
			failSpeech(message);
		});

		localSpeaker.onClose((code: number | null) => {
			if (myGen !== audioGeneration) return;
			if (code !== 0 && code !== null) log(`player exited (code ${code})`);
			ttsSession = null;
			playNextChunk();
		});

		const localTts = openTts(
			apiKey,
			chunk,
			{
				onAudio: (buffer: Buffer) => localSpeaker.write(buffer),
				onDone: () => {
					localTts.close();
					localSpeaker.end();
				},
				onError: (message: string) => failSpeech(message),
			},
			{ baseUrl: activeConfig.deepgram.baseUrl, tts: activeConfig.tts },
		);
		ttsSession = localTts;
	};

	const turnOff = (): void => {
		turnOnGeneration += 1;
		teardownAudio();
		teardownSpeech();
		state = "off";
		turnStartedByVoice = false;
		settledWhileSpeaking = false;
		activeKey = null;
		setStatus(undefined);
		log("state off");
	};

	const reporting = createReporting(pi);

	/**
	 * Read the config once per extension instance. The extension never writes it,
	 * so an edit needs `/reload`, a new/resumed/forked session, or a restart.
	 */
	const ensureConfig = (): VoiceConfig => {
		if (!configLoaded) {
			const loaded = loadVoiceConfig();
			activeConfig = loaded.config;
			log = createDebugLog(activeConfig.debug.enabled, activeConfig.debug.path);
			log("config loaded");
			configError = loaded.error;
			configLoaded = true;
		}
		return activeConfig;
	};

	/** The session override wins over the file; every user-visible mode uses this. */
	const effectiveMode = (): VoiceMode => sessionMode ?? ensureConfig().defaultMode;

	/** Cached config problems are reported on the first `/voice` use, never at startup. */
	const reportConfigIssues = (ctx: ExtensionContext): void => {
		ensureConfig();
		if (configError !== undefined) {
			reporting.notifyOnce(ctx.ui, `voice-mode: config: ${configError}`, "warning");
		}
	};

	const reportExhausted = (ctx: ExtensionContext): void => {
		log("no usable key");
		reporting.keyEvent("Voice-mode: ⛔ No usable API key", "error");
		ctx.ui.notify(`voice-mode: no usable Deepgram API key — see ${voiceKeysPath()}`, "error");
		turnOff();
	};

	/**
	 * Report what a key resolution did. Positions are 1-based indices into the
	 * file as it was read; the key values themselves never appear.
	 */
	const reportKeyResolution = (ctx: ExtensionContext, resolution: KeyResolution): void => {
		if (resolution.envRejected) {
			reporting.notifyOnce(
				ctx.ui,
				"voice-mode: DEEPGRAM_API_KEY rejected — falling back to voice-mode-keys.json",
				"warning",
			);
		}

		if (resolution.loadError !== null) {
			reporting.notifyOnce(ctx.ui, `voice-mode: keys file: ${resolution.loadError}`, "warning");
		}

		if (resolution.error !== null) {
			log(`key check aborted: ${resolution.error}`);
			ctx.ui.notify(`voice-mode: ${resolution.error}`, "error");
			return;
		}

		if (resolution.rejected.length > 0) {
			ctx.ui.notify(`voice-mode: removed ${resolution.rejected.length} unusable key(s)`, "warning");
			for (const entry of resolution.rejected) {
				reporting.keyEvent(`Voice-mode: key #${entry.position} removed (rejected)`, "warning");
			}
		}

		// The probe already proved this key valid, so a failed save is not fatal:
		// the key stays in the file and the deletion simply happens again next time.
		if (resolution.saveError !== null) {
			ctx.ui.notify(`voice-mode: could not save keys file: ${resolution.saveError}`, "error");
		}
	};

	/** The preferred key: the environment key, trimmed, or null when unset or empty. */
	const environmentKey = (): string | null => process.env.DEEPGRAM_API_KEY?.trim() || null;

	/** Probe the environment key first, then the file; a probe failure aborts. */
	const resolveKeys = (): Promise<KeyResolution> =>
		resolveVoiceKeys({
			envKey: environmentKey(),
			loadKeys: loadVoiceKeys,
			probe: probing,
			save: saveVoiceKeys,
		});

	/** The auth-probe target, always built from the current config. */
	const probeOptions = (): { url: string; timeoutMs: number } => ({
		url: authProbeUrl(activeConfig.deepgram.baseUrl),
		timeoutMs: activeConfig.deepgram.authProbeTimeout,
	});

	const probing = (key: string) => probeKey(key, probeOptions());

	/**
	 * Probe the keys file before every turn-on. A definite rejection removes the
	 * key; an unverifiable key aborts the turn-on and changes nothing, because a
	 * transient network error must never cost the user a working key.
	 */
	const resolveTurnKey = async (ctx: ExtensionContext): Promise<string | null> => {
		const resolution = await resolveKeys();
		reportKeyResolution(ctx, resolution);

		if (resolution.error !== null) return null;
		if (resolution.key === null) {
			reportExhausted(ctx);
			return null;
		}
		activeKey = resolution.key;
		return resolution.key;
	};

	/**
	 * `/voice status` verifies the key without using it: the selected key is never
	 * cached, so the next turn-on probes again. Status is a query — a missing key
	 * reports but never turns voice mode off.
	 */
	const probeKeyForStatus = async (ctx: ExtensionContext): Promise<KeyStatusReport> => {
		if (activeKey !== null) return { kind: "in-use" };

		const resolution = await resolveKeys();
		reportKeyResolution(ctx, resolution);

		if (resolution.error !== null) return { kind: "unverified" };
		if (resolution.source === "env") return { kind: "env" };
		if (resolution.key === null) return { kind: "none", envRejected: resolution.envRejected };
		const removed =
			resolution.saveAttempted && resolution.saveError === null ? resolution.rejected.length : 0;
		return {
			kind: "ready",
			keysInFile: resolution.keysInFile,
			removed,
			envRejected: resolution.envRejected,
		};
	};

	/**
	 * One STT socket. The key was probed seconds ago, so a failed handshake is a
	 * connection problem, not a bad key: notify and fall back to off.
	 */
	const openSttSocket = (ctx: ExtensionContext, myGen: number, key: string): void => {
		let opened = false;

		const current = (): boolean => myGen === audioGeneration;

		const failHandshake = (): void => {
			if (socket) {
				socket.close();
				socket = null;
			}
			log("handshake failed");
			ctx.ui.notify("voice-mode: could not connect — Deepgram unreachable", "error");
			turnOff();
		};

		const session = openStt(
			key,
			{
				onOpen() {
					if (!current()) return;
					opened = true;
				},
				onInterim(text: string) {
					if (!current() || utteranceClosing) return;
					interim = text;
					renderEditor();
				},
				onFinal(text: string) {
					if (!current() || utteranceClosing) return;
					finals.push(text);
					// The final supersedes the interim it was built from.
					interim = "";
					renderEditor();
					// Match against committed text only: interim results never end the utterance.
					const committed = committedText({ base: editorBase, finals, interim: "" });
					// The off phrase wins over the stop phrase: it ends voice mode, not the utterance.
					if (activeConfig.offPhrase !== "") {
						const off = matchStopPhrase(committed, activeConfig.offPhrase);
						if (off.matched) {
							log("off phrase matched");
							ctx.ui.setEditorText(off.remainder);
							ctx.ui.notify("voice-mode: off", "info");
							turnOff();
							return;
						}
					}
					// An empty stop phrase disables stop-phrase sending entirely.
					if (activeConfig.stopPhrase === "") return;
					const match = matchStopPhrase(committed, activeConfig.stopPhrase);
					if (!match.matched) return;
					log("stop phrase matched");
					utteranceClosing = true;
					stopRemainder = match.remainder;
					state = nextState(state, "stop-phrase");
					beginFinalize();
				},
				onError(message: string) {
					if (!current()) return;
					if (!opened) {
						failHandshake();
						return;
					}
					log(`socket error: ${message}`);
					ctx.ui.notify(message, "error");
					turnOff();
				},
				onClose() {
					if (!current()) return;
					if (!opened) {
						failHandshake();
						return;
					}
					log(`socket close (state ${state})`);
					if (state === "listening") {
						ctx.ui.notify("voice-mode: connection closed", "warning");
						turnOff();
						return;
					}
					if (state === "finalizing") finishSend();
				},
			},
			{
				baseUrl: activeConfig.deepgram.baseUrl,
				stt: activeConfig.stt,
				prebufferBytes: activeConfig.pcmPrebufferBytes,
			},
		);
		socket = session;
	};

	/**
	 * Turn voice mode on: read the config, report what is unusable, probe the
	 * keys, then enter the state the mode calls for. No key, no voice mode.
	 */
	const turnOn = async (ctx: ExtensionContext): Promise<void> => {
		currentCtx = ctx;
		if (ctx.mode !== "tui") {
			ctx.ui.notify("voice-mode requires the interactive TUI", "warning");
			state = "off";
			renderStatus();
			return;
		}

		const myProbe = ++turnOnGeneration;
		reportConfigIssues(ctx);

		const key = await resolveTurnKey(ctx);
		// A second toggle (or an off) while the probe ran wins.
		if (myProbe !== turnOnGeneration) return;
		if (key === null) return;

		// Turning on while the agent is busy parks in `armed`; `agent_settled` starts listening.
		const mode = effectiveMode();
		state = restingState(mode, !ctx.isIdle());
		log(`turned on (mode ${mode}, ${state})`);
		if (state === "listening") startListening(ctx);
		else renderStatus();
	};

	/** Start the recorder, the meter and the STT socket. Text-to-speech modes never get here. */
	const startListening = (ctx: ExtensionContext): void => {
		currentCtx = ctx;
		const key = activeKey;
		if (key === null) {
			reportExhausted(ctx);
			return;
		}

		editorBase = ctx.ui.getEditorText().trim();
		finals = [];
		interim = "";
		stopRemainder = "";
		state = "listening";
		audioGeneration += 1;
		const myGen = audioGeneration;
		utteranceClosing = false;
		log(`listening (gen ${myGen}, ${sttUrl(activeConfig.deepgram.baseUrl, activeConfig.stt)})`);
		startMeter();

		const rec = startRecorder(activeConfig.audio.capture);
		recorder = rec;

		rec.onData((chunk: Buffer) => {
			if (myGen !== audioGeneration || !socket) return;
			currentLevel = rmsFromPcm16(chunk);
			socket.sendAudio(chunk);
		});

		rec.onError((message: string) => {
			if (myGen !== audioGeneration) return;
			log(`recorder error: ${message}`);
			ctx.ui.notify(message, "error");
			turnOff();
		});

		rec.onExit((code: number | null) => {
			if (myGen !== audioGeneration) return;
			if (state === "listening" && code !== 0 && code !== null) {
				log(`recorder exit ${code}`);
				ctx.ui.notify(`voice-mode: recorder exited (code ${code})`, "warning");
				turnOff();
			}
		});

		openSttSocket(ctx, myGen, key);
	};

	const beginFinalize = (): void => {
		stopMeter();
		startMarquee(MARQUEE_TICK_MS);
		// Stop the mic first so no more audio is enqueued.
		recorder?.kill();
		socket?.close();
		finalizeTimer = setTimeout(finishSend, activeConfig.finalizeTimeout);
	};

	const finishSend = (): void => {
		if (state !== "finalizing") return;
		teardownAudio();

		const ctx = currentCtx;
		if (!ctx) {
			state = "off";
			renderStatus();
			return;
		}

		const text = stopRemainder.trim();
		if (text === "") {
			ctx.ui.notify("voice-mode: nothing to send", "warning");
			state = nextState(state, "empty");
			startListening(ctx);
			return;
		}

		if (!ctx.isIdle()) {
			ctx.ui.notify("voice-mode: agent is busy — transcript left in the editor", "warning");
			ctx.ui.setEditorText(text);
			state = nextState(state, "send-failed");
			// Off again, so no key is in use: the next turn-on probes afresh.
			activeKey = null;
			renderStatus();
			log("send skipped: agent busy");
			return;
		}

		try {
			pi.sendUserMessage(text);
		} catch {
			ctx.ui.notify("voice-mode: send failed — transcript left in the editor", "error");
			ctx.ui.setEditorText(text);
			state = nextState(state, "send-failed");
			activeKey = null;
			renderStatus();
			log("send failed");
			return;
		}

		ctx.ui.setEditorText("");
		state = nextState(state, "send");
		// In `t2s` there is no voice turn to remember: every reply is spoken.
		turnStartedByVoice = true;
		renderStatus();
		log("sent, parked until agent settles");
	};

	const toggle = (ctx: ExtensionContext): void => {
		currentCtx = ctx;
		if (state !== "off") {
			log(`toggle ${state} → off`);
			turnOff();
			return;
		}
		void turnOn(ctx);
	};

	/**
	 * Change the mode for this session only. While engaged the audio is torn down
	 * and the new mode's resting state is entered with the already-probed key, so
	 * no second probe happens and the config is never written.
	 */
	const setMode = (ctx: ExtensionContext, mode: VoiceMode): void => {
		currentCtx = ctx;
		if (mode === effectiveMode()) {
			ctx.ui.notify(`voice-mode: already ${mode}`, "info");
			return;
		}
		if (state === "finalizing") {
			ctx.ui.notify("voice-mode: finalizing — try again", "warning");
			return;
		}

		sessionMode = mode;
		ctx.ui.notify(`voice-mode: mode ${mode}`, "info");
		if (state === "off") return;

		teardownAudio();
		teardownSpeech();
		turnStartedByVoice = false;
		settledWhileSpeaking = false;
		const resting = restingState(mode, !ctx.isIdle());
		state = resting;
		log(`mode switch → ${mode} (${resting})`);
		if (resting === "listening") startListening(ctx);
		else renderStatus();
	};

	pi.registerEntryRenderer(KEY_EVENT_TYPE, createKeyEventRenderer());

	pi.on("session_start", (_event, ctx) => {
		currentCtx = ctx;
		sessionMode = null;
		configLoaded = false;
		ensureConfig();
	});

	pi.on("agent_settled", (_event, ctx) => {
		currentCtx = ctx;
		if (state === "speaking") {
			// The audio outlives the turn; the re-arm waits in finishSpeech().
			settledWhileSpeaking = true;
			return;
		}
		const event = settleEvent(effectiveMode());
		if (event === null || state !== "armed") return;
		turnStartedByVoice = false;
		state = nextState(state, event);
		startListening(ctx);
	});

	pi.on("message_end", (event, ctx) => {
		currentCtx = ctx;
		// A reply that lands after the user turned voice off is never spoken, and is
		// not left in the queue for the next turn-on.
		if (state === "off") return;
		// `s2t` never speaks and never touches the player.
		if (!speaks(effectiveMode())) return;
		// Typed conversations and turns the user did not start by voice stay silent in `s2s`.
		if (!speaksReply(effectiveMode(), turnStartedByVoice)) return;
		const text = speakableText(assistantText(event.message as unknown as AssistantMessageLike));
		if (text === "") return;
		speechQueue.push(...chunkText(text, activeConfig.tts.chunkChars));
		if (state !== "armed") return;
		state = nextState(state, "speak");
		startMarquee(MARQUEE_SPEAKING_TICK_MS);
		playNextChunk();
	});

	pi.on("session_shutdown", () => {
		turnOff();
	});

	pi.registerShortcut(TOGGLE_SHORTCUT, {
		description: "Toggle voice mode (Deepgram)",
		handler: (ctx) => {
			currentCtx = ctx;
			toggle(ctx);
		},
	});

	pi.registerCommand("voice", {
		description: "Turn voice mode on/off, show status, or change the mode",
		getArgumentCompletions: voiceCommandCompletions,
		handler: async (args, ctx) => {
			currentCtx = ctx;
			const command = parseVoiceCommand(args);
			if (command === null) {
				ctx.ui.notify("usage: /voice [on|off|status|mode <s2t|t2s|s2s>]", "warning");
				return;
			}

			reportConfigIssues(ctx);

			if (command.kind === "on") {
				if (state === "off") void turnOn(ctx);
				else ctx.ui.notify(`voice-mode: already ${state}`, "info");
				return;
			}
			if (command.kind === "off") {
				turnOff();
				return;
			}
			if (command.kind === "status") {
				// Snapshot before the probe so a slow check cannot report the wrong state.
				const snapshot = state;
				const mode = effectiveMode();
				const key = await probeKeyForStatus(ctx);
				ctx.ui.notify(formatVoiceStatusLine(snapshot, mode, key, voiceKeysPath()), "info");
				return;
			}
			if (command.mode === null) {
				ctx.ui.notify(
					`voice-mode: mode ${effectiveMode()} (default ${ensureConfig().defaultMode})`,
					"info",
				);
				return;
			}
			setMode(ctx, command.mode);
		},
	});
}
