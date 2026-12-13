import assert from "node:assert/strict";
import test from "node:test";
import { DEFAULT_VOICE_CONFIG } from "../src/config/schema.ts";
import { authProbeUrl, httpBase, sttUrl, ttsUrl, wsBase } from "../src/deepgram/endpoints.ts";

const BASE = DEFAULT_VOICE_CONFIG.deepgram.baseUrl;
const STT = DEFAULT_VOICE_CONFIG.stt;
const TTS = DEFAULT_VOICE_CONFIG.tts;

const DEFAULT_LISTEN_URL =
	"wss://api.deepgram.com/v1/listen?model=nova-3&language=en&encoding=linear16&sample_rate=16000&channels=1&interim_results=true&endpointing=300&punctuate=true&smart_format=true";

const DEFAULT_SPEAK_URL =
	"wss://api.deepgram.com/v2/speak?model=flux-rufus-en&speed=1.3&expressivity=0&encoding=linear16&sample_rate=24000";

test("the default listen URL is byte-identical", () => {
	assert.equal(sttUrl(BASE, STT), DEFAULT_LISTEN_URL);
});

test("model and language override the defaults", () => {
	const url = sttUrl(BASE, { ...STT, model: "nova-2", language: "de" });
	assert.ok(
		url.startsWith("wss://api.deepgram.com/v1/listen?model=nova-2&language=de&encoding=linear16&"),
	);
});

test("the nine listen parameters keep the documented order", () => {
	const names = [
		"model=",
		"language=",
		"encoding=",
		"sample_rate=",
		"channels=",
		"interim_results=",
		"endpointing=",
		"punctuate=",
		"smart_format=",
	];
	const positions = names.map((name) => DEFAULT_LISTEN_URL.indexOf(name));
	for (let i = 1; i < positions.length; i++) {
		assert.ok(positions[i - 1] < positions[i], `${names[i - 1]} must precede ${names[i]}`);
	}
});

test("values are URL-encoded", () => {
	const url = sttUrl(BASE, { ...STT, model: "a b", language: "en&x=1" });
	assert.ok(url.includes("model=a%20b&language=en%26x%3D1"));
});

test("the default speak URL is byte-identical", () => {
	assert.equal(ttsUrl(BASE, TTS), DEFAULT_SPEAK_URL);
});

test("the speak model is percent-encoded", () => {
	assert.ok(ttsUrl(BASE, { ...TTS, model: "flux/a" }).includes("model=flux%2Fa"));
});

test("false booleans render as false", () => {
	const url = sttUrl(BASE, {
		...STT,
		interimResults: false,
		punctuate: false,
		smartFormat: false,
	});
	assert.ok(url.includes("interim_results=false"));
	assert.ok(url.includes("punctuate=false"));
	assert.ok(url.includes("smart_format=false"));
});

test("a trailing slash on the base is trimmed", () => {
	assert.equal(httpBase("https://api.deepgram.com///"), "https://api.deepgram.com");
	assert.ok(
		sttUrl("https://api.deepgram.com/", STT).startsWith("wss://api.deepgram.com/v1/listen?"),
	);
});

test("an http base becomes ws", () => {
	assert.equal(wsBase("http://localhost:8080"), "ws://localhost:8080");
	assert.ok(sttUrl("http://localhost:8080", STT).startsWith("ws://localhost:8080/v1/listen?"));
});

test("the auth probe appends the probe path", () => {
	assert.equal(authProbeUrl(BASE), "https://api.deepgram.com/v1/auth/token");
});
