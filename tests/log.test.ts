import assert from "node:assert/strict";
import { existsSync, mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { createDebugLog } from "../src/session/log.ts";

function freshPath(): string {
	return join(mkdtempSync(join(tmpdir(), "voice-log-")), "voice-debug.log");
}

test("a disabled logger leaves no file behind", () => {
	const path = freshPath();
	createDebugLog(false, path)("hidden");
	assert.equal(existsSync(path), false);
});

test("an enabled logger appends one timestamped line", () => {
	const path = freshPath();
	createDebugLog(true, path)("config loaded");
	const lines = readFileSync(path, "utf8").split("\n");
	assert.equal(lines.length, 2);
	assert.match(lines[0] as string, /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z config loaded$/);
});

test("two writes append rather than truncate", () => {
	const path = freshPath();
	const log = createDebugLog(true, path);
	log("first");
	log("second");
	const lines = readFileSync(path, "utf8").trim().split("\n");
	assert.equal(lines.length, 2);
	assert.ok(lines[0]?.endsWith("first"));
	assert.ok(lines[1]?.endsWith("second"));
});
