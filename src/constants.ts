/**
 * Values the user cannot configure: shortcut and status identifiers, the
 * built-in phrases, the Deepgram API paths, and the meter and marquee optics.
 * Every tunable value lives in the config schema instead.
 */

/** Shortcut and status identifiers. */
export const TOGGLE_SHORTCUT = "alt+v";
export const STATUS_KEY = "voice-mode";

/** Trailing words that end an utterance and trigger the send. */
export const STOP_PHRASE = "I am done";

/** Trailing words that turn voice mode off and leave the rest in the editor. */
export const OFF_PHRASE = "voice mode off";

/** Deepgram API paths, appended to the configured base URL. */
export const API_AUTH_PROBE_PATH = "/v1/auth/token";
export const API_STT_PATH = "/v1/listen";
export const API_TTS_PATH = "/v2/speak";

/** Default capture binary: ffmpeg from PulseAudio/PipeWire to stdout. */
export const RECORDER_COMMAND = "ffmpeg";

/** Default playback binary: ffplay reading raw PCM on stdin. */
export const PLAYER_COMMAND = "ffplay";

/** ffmpeg capture argv with the sample rate filled in from `stt.sampleRate`. */
export function defaultCaptureArgs(sampleRate: number): string[] {
	return [
		"-hide_banner",
		"-nostdin",
		"-loglevel",
		"error",
		"-f",
		"pulse",
		"-i",
		"default",
		"-f",
		"s16le",
		"-ar",
		String(sampleRate),
		"-ac",
		"1",
		"-",
	];
}

/** ffplay playback argv with the sample rate filled in from `tts.sampleRate`. */
export function defaultPlaybackArgs(sampleRate: number): string[] {
	return [
		"-nodisp",
		"-autoexit",
		"-loglevel",
		"error",
		"-f",
		"s16le",
		"-sample_rate",
		String(sampleRate),
		"-ch_layout",
		"mono",
		"-",
	];
}

/** Audio meter — a rolling waveform rendered in the status row while listening. */
export const METER_CELLS = 6;
export const METER_TICK_MS = 60;
export const METER_FLOOR_DB = -50;
export const METER_CEILING_DB = -10;

/** Finalizing and speaking have no audio level, so their row animates a sweeping band. */
export const MARQUEE_TICK_MS = 60;
export const MARQUEE_SPEAKING_TICK_MS = 120;
