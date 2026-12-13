/**
 * Deepgram endpoint construction. One configured base URL feeds the HTTP auth
 * probe and both WebSocket streams; the API paths are fixed constants.
 */

import type { SttConfig, TtsConfig } from "../config/schema.ts";
import { API_AUTH_PROBE_PATH, API_STT_PATH, API_TTS_PATH } from "../constants.ts";

/** The base URL without trailing slashes, for HTTP use. */
export function httpBase(baseUrl: string): string {
	return baseUrl.trim().replace(/\/+$/, "");
}

/** The base URL as a WebSocket origin: `https` becomes `wss`, `http` becomes `ws`. */
export function wsBase(baseUrl: string): string {
	return httpBase(baseUrl)
		.replace(/^https:/, "wss:")
		.replace(/^http:/, "ws:");
}

/** The HTTP auth-probe endpoint used to verify a key. */
export function authProbeUrl(baseUrl: string): string {
	return `${httpBase(baseUrl)}${API_AUTH_PROBE_PATH}`;
}

/** The streaming listen URL, with the parameters in their documented order. */
export function sttUrl(baseUrl: string, stt: SttConfig): string {
	const query = [
		`model=${encodeURIComponent(stt.model)}`,
		`language=${encodeURIComponent(stt.language)}`,
		"encoding=linear16",
		`sample_rate=${stt.sampleRate}`,
		"channels=1",
		`interim_results=${stt.interimResults}`,
		`endpointing=${stt.endpointing}`,
		`punctuate=${stt.punctuate}`,
		`smart_format=${stt.smartFormat}`,
	];
	return `${wsBase(baseUrl)}${API_STT_PATH}?${query.join("&")}`;
}

/** The streaming speak URL for one chunk. */
export function ttsUrl(baseUrl: string, tts: TtsConfig): string {
	const query = new URLSearchParams({
		model: tts.model,
		speed: String(tts.speed),
		expressivity: String(tts.expressivity),
		encoding: "linear16",
		sample_rate: String(tts.sampleRate),
	});
	return `${wsBase(baseUrl)}${API_TTS_PATH}?${query.toString()}`;
}
