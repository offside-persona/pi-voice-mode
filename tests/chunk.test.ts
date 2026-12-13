import assert from "node:assert/strict";
import test from "node:test";
import { chunkText } from "../src/text/chunk.ts";

test("a short text is a single chunk", () => {
	assert.deepEqual(chunkText("hello world", 100), ["hello world"]);
});

test("a chunk never exceeds the limit and keeps words in order", () => {
	const words = Array.from({ length: 40 }, (_value, index) => `w${index + 1}`);
	const joined = words.join(" ");
	const chunks = chunkText(joined, 40);
	for (const chunk of chunks) assert.ok(chunk.length <= 40, `chunk too long: ${chunk}`);
	assert.equal(chunks.join(" "), joined);
});

test("sentence boundaries are preferred", () => {
	assert.deepEqual(chunkText("First sentence. Second sentence.", 20), [
		"First sentence.",
		"Second sentence.",
	]);
});

test("an over-long sentence splits at a word boundary", () => {
	assert.deepEqual(chunkText("aaaa bbbb cccc dddd", 10), ["aaaa bbbb", "cccc dddd"]);
});

test("a token longer than the limit is hard-split", () => {
	const chunks = chunkText("abcdefghijklmnop", 5);
	assert.deepEqual(chunks, ["abcde", "fghij", "klmno", "p"]);
	assert.equal(chunks.join(""), "abcdefghijklmnop");
});

test("whitespace-only input yields no chunks", () => {
	assert.deepEqual(chunkText("   ", 10), []);
});
