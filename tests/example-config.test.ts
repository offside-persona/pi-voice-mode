import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { DEFAULT_VOICE_CONFIG } from "../src/config/schema.ts";

const EXAMPLE_URL = new URL("../voice-mode.example.json", import.meta.url);

test("the example config deep-equals the shipped defaults", () => {
	const example = JSON.parse(readFileSync(EXAMPLE_URL, "utf8"));
	assert.deepEqual(example, DEFAULT_VOICE_CONFIG);
});

test("the example config ends with a newline", () => {
	assert.ok(readFileSync(EXAMPLE_URL, "utf8").endsWith("\n"));
});
