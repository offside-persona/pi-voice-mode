/**
 * The voice-mode configuration schema: every type, every default and the
 * validator that turns the parsed JSON into a `VoiceConfig`. This module owns
 * the only copy of the defaults; documents and the example file follow it.
 */

import {
	defaultCaptureArgs,
	defaultPlaybackArgs,
	OFF_PHRASE,
	PLAYER_COMMAND,
	RECORDER_COMMAND,
	STOP_PHRASE,
} from "../constants.ts";
import type { VoiceMode } from "../policy.ts";

/** One external audio command and its verbatim argv. */
export interface AudioCommand {
	command: string;
	args: string[];
}

/** Deepgram transport settings shared by STT, TTS and the auth probe. */
export interface DeepgramConfig {
	baseUrl: string;
	authProbeTimeout: number;
}

/** Streaming speech-to-text settings. */
export interface SttConfig {
	model: string;
	language: string;
	sampleRate: number;
	endpointing: number;
	interimResults: boolean;
	punctuate: boolean;
	smartFormat: boolean;
}

/** Streaming text-to-speech settings. */
export interface TtsConfig {
	model: string;
	speed: number;
	expressivity: number;
	sampleRate: number;
	chunkChars: number;
	stallTimeout: number;
}

/** The capture and playback commands, replaced wholesale when supplied. */
export interface AudioConfig {
	capture: AudioCommand;
	playback: AudioCommand;
}

/** Opt-in debug logging. */
export interface DebugConfig {
	enabled: boolean;
	path: string;
}

/** The whole configuration, as read from `voice-mode.json`. */
export interface VoiceConfig {
	defaultMode: VoiceMode;
	stopPhrase: string;
	/** Empty string disables the off phrase. */
	offPhrase: string;
	finalizeTimeout: number;
	pcmPrebufferBytes: number;
	deepgram: DeepgramConfig;
	stt: SttConfig;
	tts: TtsConfig;
	audio: AudioConfig;
	debug: DebugConfig;
}

/** A parsed config plus the semicolon-joined list of problems, if any. */
export interface VoiceConfigParseResult {
	config: VoiceConfig;
	error?: string;
}

/** A fresh copy of the defaults, including both argv arrays. */
export function defaultVoiceConfig(): VoiceConfig {
	return {
		defaultMode: "s2s",
		stopPhrase: STOP_PHRASE,
		offPhrase: OFF_PHRASE,
		finalizeTimeout: 3000,
		pcmPrebufferBytes: 64000,
		deepgram: {
			baseUrl: "https://api.deepgram.com",
			authProbeTimeout: 3000,
		},
		stt: {
			model: "nova-3",
			language: "en",
			sampleRate: 16000,
			endpointing: 300,
			interimResults: true,
			punctuate: true,
			smartFormat: true,
		},
		tts: {
			model: "flux-rufus-en",
			speed: 1.3,
			expressivity: 0,
			sampleRate: 24000,
			chunkChars: 1800,
			stallTimeout: 20000,
		},
		audio: {
			capture: { command: RECORDER_COMMAND, args: defaultCaptureArgs(16000) },
			playback: { command: PLAYER_COMMAND, args: defaultPlaybackArgs(24000) },
		},
		debug: {
			enabled: false,
			path: "/tmp/voice-debug.log",
		},
	};
}

/** The shipped defaults, frozen at the top level only. */
export const DEFAULT_VOICE_CONFIG: VoiceConfig = Object.freeze(defaultVoiceConfig());

/** True for a plain JSON object, which is what every config section must be. */
function isRecord(value: unknown): value is Record<string, unknown> {
	return typeof value === "object" && value !== null && !Array.isArray(value);
}

/** Deepgram accepts 0.5-1.5 in 0.05 steps; float multiplication makes exact equality useless. */
function isSpeedStep(speed: number): boolean {
	if (speed < 0.5 || speed > 1.5) return false;
	const steps = speed / 0.05;
	return Math.abs(steps - Math.round(steps)) <= 1e-9;
}

function readString(
	source: Record<string, unknown>,
	key: string,
	fallback: string,
	message: string,
	errors: string[],
	allowEmpty = false,
): string {
	const value = source[key];
	if (value === undefined) return fallback;
	if (typeof value !== "string") {
		errors.push(message);
		return fallback;
	}
	const trimmed = value.trim();
	if (!allowEmpty && trimmed === "") {
		errors.push(message);
		return fallback;
	}
	return trimmed;
}

function readInteger(
	source: Record<string, unknown>,
	key: string,
	fallback: number,
	message: string,
	min: number,
	max: number,
	errors: string[],
): number {
	const value = source[key];
	if (value === undefined) return fallback;
	if (typeof value !== "number" || !Number.isInteger(value) || value < min || value > max) {
		errors.push(message);
		return fallback;
	}
	return value;
}

function readBoolean(
	source: Record<string, unknown>,
	key: string,
	fallback: boolean,
	message: string,
	errors: string[],
): boolean {
	const value = source[key];
	if (value === undefined) return fallback;
	if (typeof value !== "boolean") {
		errors.push(message);
		return fallback;
	}
	return value;
}

function readBaseUrl(source: Record<string, unknown>, fallback: string, errors: string[]): string {
	const value = source.baseUrl;
	if (value === undefined) return fallback;
	if (typeof value !== "string" || !/^https?:\/\//.test(value.trim())) {
		errors.push("deepgram.baseUrl must be an http(s) URL");
		return fallback;
	}
	return value.trim();
}

/** Read one half of the audio config; a missing half is reported, not merged. */
function readAudioCommand(
	value: unknown,
	name: string,
	fallback: AudioCommand,
	errors: string[],
): AudioCommand {
	if (!isRecord(value)) {
		errors.push(`${name} must be an object`);
		return { command: fallback.command, args: [...fallback.args] };
	}
	if (value.command === undefined) {
		errors.push(`${name}.command must be a non-empty string`);
	}
	const command = readString(
		value,
		"command",
		fallback.command,
		`${name}.command must be a non-empty string`,
		errors,
	);
	let args = [...fallback.args];
	if (value.args === undefined) {
		errors.push(`${name}.args must be an array of strings`);
	} else if (!Array.isArray(value.args) || value.args.some((arg) => typeof arg !== "string")) {
		errors.push(`${name}.args must be an array of strings`);
	} else {
		args = [...(value.args as string[])];
	}
	return { command, args };
}

const TTS_SAMPLE_RATES = [8000, 16000, 24000, 32000, 44100, 48000];

/**
 * Validate the parsed JSON against the schema. Unknown keys are ignored; every
 * invalid field keeps its default and contributes one message to `error`.
 */
export function parseVoiceConfig(raw: unknown): VoiceConfigParseResult {
	const config = defaultVoiceConfig();
	if (!isRecord(raw)) return { config, error: "expected a JSON object" };

	const errors: string[] = [];

	if (raw.defaultMode !== undefined) {
		if (raw.defaultMode === "s2t" || raw.defaultMode === "t2s" || raw.defaultMode === "s2s") {
			config.defaultMode = raw.defaultMode;
		} else {
			errors.push("defaultMode must be one of s2t, t2s, s2s");
		}
	}

	config.stopPhrase = readString(
		raw,
		"stopPhrase",
		config.stopPhrase,
		"stopPhrase must be a string",
		errors,
		true,
	);
	config.offPhrase = readString(
		raw,
		"offPhrase",
		config.offPhrase,
		"offPhrase must be a string",
		errors,
		true,
	);
	config.finalizeTimeout = readInteger(
		raw,
		"finalizeTimeout",
		config.finalizeTimeout,
		"finalizeTimeout must be an integer between 500 and 30000",
		500,
		30000,
		errors,
	);
	config.pcmPrebufferBytes = readInteger(
		raw,
		"pcmPrebufferBytes",
		config.pcmPrebufferBytes,
		"pcmPrebufferBytes must be an integer between 0 and 262144",
		0,
		262144,
		errors,
	);

	if (raw.deepgram !== undefined) {
		if (!isRecord(raw.deepgram)) {
			errors.push("deepgram must be an object");
		} else {
			const base = config.deepgram;
			config.deepgram = {
				baseUrl: readBaseUrl(raw.deepgram, base.baseUrl, errors),
				authProbeTimeout: readInteger(
					raw.deepgram,
					"authProbeTimeout",
					base.authProbeTimeout,
					"deepgram.authProbeTimeout must be an integer between 500 and 30000",
					500,
					30000,
					errors,
				),
			};
		}
	}

	if (raw.stt !== undefined) {
		if (!isRecord(raw.stt)) {
			errors.push("stt must be an object");
		} else {
			const base = config.stt;
			config.stt = {
				model: readString(
					raw.stt,
					"model",
					base.model,
					"stt.model must be a non-empty string",
					errors,
				),
				language: readString(
					raw.stt,
					"language",
					base.language,
					"stt.language must be a non-empty string",
					errors,
				),
				sampleRate: readInteger(
					raw.stt,
					"sampleRate",
					base.sampleRate,
					"stt.sampleRate must be an integer between 8000 and 48000",
					8000,
					48000,
					errors,
				),
				endpointing: readInteger(
					raw.stt,
					"endpointing",
					base.endpointing,
					"stt.endpointing must be an integer between 10 and 5000",
					10,
					5000,
					errors,
				),
				interimResults: readBoolean(
					raw.stt,
					"interimResults",
					base.interimResults,
					"stt.interimResults must be a boolean",
					errors,
				),
				punctuate: readBoolean(
					raw.stt,
					"punctuate",
					base.punctuate,
					"stt.punctuate must be a boolean",
					errors,
				),
				smartFormat: readBoolean(
					raw.stt,
					"smartFormat",
					base.smartFormat,
					"stt.smartFormat must be a boolean",
					errors,
				),
			};
		}
	}

	if (raw.tts !== undefined) {
		if (!isRecord(raw.tts)) {
			errors.push("tts must be an object");
		} else {
			const base = config.tts;
			const speed = raw.tts.speed;
			const validSpeed =
				speed === undefined ||
				(typeof speed === "number" && Number.isFinite(speed) && isSpeedStep(speed));
			if (!validSpeed) errors.push("tts.speed must be a number between 0.5 and 1.5 in 0.05 steps");

			const sampleRate = raw.tts.sampleRate;
			const validSampleRate =
				sampleRate === undefined ||
				(typeof sampleRate === "number" && TTS_SAMPLE_RATES.includes(sampleRate));
			if (!validSampleRate) {
				errors.push("tts.sampleRate must be one of 8000, 16000, 24000, 32000, 44100, 48000");
			}

			config.tts = {
				model: readString(
					raw.tts,
					"model",
					base.model,
					"tts.model must be a non-empty string",
					errors,
				),
				speed: validSpeed && typeof speed === "number" ? speed : base.speed,
				expressivity: readInteger(
					raw.tts,
					"expressivity",
					base.expressivity,
					"tts.expressivity must be an integer between -2 and 2",
					-2,
					2,
					errors,
				),
				sampleRate:
					validSampleRate && typeof sampleRate === "number" ? sampleRate : base.sampleRate,
				chunkChars: readInteger(
					raw.tts,
					"chunkChars",
					base.chunkChars,
					"tts.chunkChars must be an integer between 100 and 2000",
					100,
					2000,
					errors,
				),
				stallTimeout: readInteger(
					raw.tts,
					"stallTimeout",
					base.stallTimeout,
					"tts.stallTimeout must be an integer between 1000 and 120000",
					1000,
					120000,
					errors,
				),
			};
		}
	}

	const audioDefaults = (): AudioConfig => ({
		capture: {
			command: RECORDER_COMMAND,
			args: defaultCaptureArgs(config.stt.sampleRate),
		},
		playback: {
			command: PLAYER_COMMAND,
			args: defaultPlaybackArgs(config.tts.sampleRate),
		},
	});

	if (raw.audio === undefined) {
		config.audio = audioDefaults();
	} else if (!isRecord(raw.audio)) {
		errors.push("audio must be an object");
		config.audio = audioDefaults();
	} else {
		const base = audioDefaults();
		config.audio = {
			capture: readAudioCommand(raw.audio.capture, "audio.capture", base.capture, errors),
			playback: readAudioCommand(raw.audio.playback, "audio.playback", base.playback, errors),
		};
	}

	if (raw.debug !== undefined) {
		if (!isRecord(raw.debug)) {
			errors.push("debug must be an object");
		} else {
			const base = config.debug;
			config.debug = {
				enabled: readBoolean(
					raw.debug,
					"enabled",
					base.enabled,
					"debug.enabled must be a boolean",
					errors,
				),
				path: readString(
					raw.debug,
					"path",
					base.path,
					"debug.path must be a non-empty string",
					errors,
				),
			};
		}
	}

	return errors.length > 0 ? { config, error: errors.join("; ") } : { config };
}
