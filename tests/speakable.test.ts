import assert from "node:assert/strict";
import test from "node:test";
import { assistantText, speakableText } from "../src/text/speakable.ts";

test("plain prose is unchanged", () => {
	assert.equal(speakableText("Two files changed."), "Two files changed.");
});

test("a fenced code block is dropped", () => {
	assert.equal(speakableText("```ts\nconst a = 1;\n```\nDone."), "Done.");
});

test("an unterminated code block is dropped", () => {
	assert.equal(speakableText("Before\n```ts\nconst a = 1;"), "Before");
});

test("inline code keeps its content without backticks", () => {
	assert.equal(speakableText("Run `npm test` now."), "Run npm test now.");
});

test("a link becomes its label", () => {
	assert.equal(speakableText("See [the docs](https://example.com/x)."), "See the docs.");
});

test("a bare url is dropped", () => {
	assert.equal(speakableText("Open https://example.com now."), "Open now.");
});

test("heading, blockquote, bullet and rule markers are removed", () => {
	assert.equal(speakableText("# Title\n> quote\n- item\n---\nend"), "Title quote item end");
});

test("emphasis asterisks are removed", () => {
	assert.equal(speakableText("This is **very** good."), "This is very good.");
});

test("table separators are dropped and cells become commas", () => {
	assert.equal(speakableText("| a | b |\n| --- | --- |\n| 1 | 2 |"), "a, b 1, 2");
});

test("text that is only a code block becomes empty", () => {
	assert.equal(speakableText("```\nx\n```"), "");
});

test("a user message yields no text", () => {
	assert.equal(assistantText({ role: "user", content: "hi" }), "");
});

test("assistant text parts are joined and thinking is ignored", () => {
	assert.equal(
		assistantText({
			role: "assistant",
			stopReason: "stop",
			content: [
				{ type: "text", text: "a" },
				{ type: "thinking", thinking: "x" },
				{ type: "text", text: "b" },
			],
		}),
		"a\n\nb",
	);
});

test("an aborted assistant message yields no text", () => {
	assert.equal(
		assistantText({
			role: "assistant",
			stopReason: "aborted",
			content: [{ type: "text", text: "a" }],
		}),
		"",
	);
});

test("an assistant message with only a tool call yields no text", () => {
	assert.equal(
		assistantText({
			role: "assistant",
			stopReason: "toolUse",
			content: [{ type: "toolCall", id: "1", name: "read", arguments: {} }],
		}),
		"",
	);
});
