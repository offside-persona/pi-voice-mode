import assert from "node:assert/strict";
import test from "node:test";
import { committedText, composeEditorText } from "../src/text/transcript.ts";

test("base alone is the editor text", () => {
	assert.equal(composeEditorText({ base: "hello", finals: [], interim: "" }), "hello");
});

test("finals follow the base", () => {
	assert.equal(
		composeEditorText({ base: "hello", finals: ["brave", "world"], interim: "" }),
		"hello brave world",
	);
});

test("the interim text is the tail", () => {
	assert.equal(
		composeEditorText({ base: "hello", finals: ["brave"], interim: "wor" }),
		"hello brave wor",
	);
});

test("committedText leaves the interim out", () => {
	assert.equal(committedText({ base: "hello", finals: ["brave"], interim: "wor" }), "hello brave");
});

test("whitespace-only parts are skipped", () => {
	assert.equal(composeEditorText({ base: "  ", finals: ["hi "], interim: " " }), "hi");
});
