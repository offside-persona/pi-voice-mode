import assert from "node:assert/strict";
import test from "node:test";
import { matchStopPhrase } from "../src/text/stop-word.ts";

test("trailing phrase is removed and the remainder keeps its punctuation", () => {
	assert.deepEqual(matchStopPhrase("Buy milk. I am done.", "I am done"), {
		matched: true,
		remainder: "Buy milk.",
	});
});

test("matching ignores case", () => {
	assert.deepEqual(matchStopPhrase("I AM DONE", "I am done"), {
		matched: true,
		remainder: "",
	});
});

test("matching ignores trailing punctuation", () => {
	assert.deepEqual(matchStopPhrase("I am done!", "I am done"), {
		matched: true,
		remainder: "",
	});
});

test("a phrase followed by more words does not match", () => {
	assert.deepEqual(matchStopPhrase("I am done with the first part", "I am done"), {
		matched: false,
		remainder: "I am done with the first part",
	});
});

test("the phrase must be the trailing word sequence", () => {
	assert.deepEqual(matchStopPhrase("I am done. Now write it", "I am done"), {
		matched: false,
		remainder: "I am done. Now write it",
	});
});

test("earlier words keep their original case", () => {
	assert.deepEqual(matchStopPhrase("Explain the DNS setup. I am done", "I am done"), {
		matched: true,
		remainder: "Explain the DNS setup.",
	});
});

test("the whole transcript can be the phrase", () => {
	assert.deepEqual(matchStopPhrase("I am done", "I am done"), {
		matched: true,
		remainder: "",
	});
});

test("a mid-sentence occurrence does not match", () => {
	assert.deepEqual(matchStopPhrase("When I am done we leave", "I am done"), {
		matched: false,
		remainder: "When I am done we leave",
	});
});

test("a phrase split across two finals matches after concatenation", () => {
	assert.deepEqual(matchStopPhrase("write the file I am" + " " + "done", "I am done"), {
		matched: true,
		remainder: "write the file",
	});
});

test("the off phrase alone leaves an empty remainder", () => {
	assert.deepEqual(matchStopPhrase("voice mode off", "voice mode off"), {
		matched: true,
		remainder: "",
	});
});

test("the off phrase after dictation leaves the dictation", () => {
	assert.deepEqual(matchStopPhrase("open the settings voice mode off", "voice mode off"), {
		matched: true,
		remainder: "open the settings",
	});
});

test("the off phrase matches across case and punctuation", () => {
	assert.deepEqual(matchStopPhrase("Open it, Voice Mode Off.", "voice mode off"), {
		matched: true,
		remainder: "Open it,",
	});
});

test("a word that merely starts with the off phrase does not match", () => {
	assert.deepEqual(matchStopPhrase("set the voice mode offline", "voice mode off"), {
		matched: false,
		remainder: "set the voice mode offline",
	});
});
