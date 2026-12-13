import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { DEFAULT_VOICE_CONFIG, type VoiceConfig } from "../src/config/schema.ts";

const README = readFileSync(new URL("../README.md", import.meta.url), "utf8");

/** Collect every leaf as a dotted path; an array counts as one leaf. */
function leafPaths(value: unknown, prefix = ""): string[] {
	if (typeof value !== "object" || value === null || Array.isArray(value)) return [prefix];
	const paths: string[] = [];
	for (const [key, child] of Object.entries(value as Record<string, unknown>)) {
		paths.push(...leafPaths(child, prefix === "" ? key : `${prefix}.${key}`));
	}
	return paths;
}

function assertDocumented(group: keyof VoiceConfig | null): void {
	const value = group === null ? DEFAULT_VOICE_CONFIG : DEFAULT_VOICE_CONFIG[group];
	const prefix = group === null ? "" : String(group);
	const paths = leafPaths(value, prefix);
	assert.ok(paths.length > 0);
	for (const path of paths) {
		assert.ok(README.includes(path), `README must document ${path}`);
	}
}

test("every top-level default is documented", () => {
	for (const key of [
		"defaultMode",
		"stopPhrase",
		"offPhrase",
		"finalizeTimeout",
		"pcmPrebufferBytes",
	]) {
		assert.ok(README.includes(key), `README must document ${key}`);
	}
});

test("every deepgram default is documented", () => {
	assertDocumented("deepgram");
});

test("every stt default is documented", () => {
	assertDocumented("stt");
});

test("every tts default is documented", () => {
	assertDocumented("tts");
});

test("every audio default is documented", () => {
	assertDocumented("audio");
});

test("every debug default is documented", () => {
	assertDocumented("debug");
});
