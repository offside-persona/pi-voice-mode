import assert from "node:assert/strict";
import test from "node:test";
import { createReporting, KEY_EVENT_TYPE } from "../src/session/reporting.ts";

function createHarness(): {
	reporting: ReturnType<typeof createReporting>;
	notified: { message: string; level: string }[];
	appended: { customType: string; data: unknown }[];
	ui: { notify(message: string, level?: "info" | "warning" | "error"): void };
} {
	const notified: { message: string; level: string }[] = [];
	const appended: { customType: string; data: unknown }[] = [];
	const reporting = createReporting({
		appendEntry<T>(customType: string, data?: T): void {
			appended.push({ customType, data });
		},
	} as never);
	const ui = {
		notify(message: string, level?: "info" | "warning" | "error"): void {
			notified.push({ message, level: level ?? "info" });
		},
	};
	return { reporting, notified, appended, ui };
}

test("the same message twice reaches the ui once", () => {
	const { reporting, notified, ui } = createHarness();
	reporting.notifyOnce(ui, "voice-mode: trouble", "warning");
	reporting.notifyOnce(ui, "voice-mode: trouble", "warning");
	assert.deepEqual(notified, [{ message: "voice-mode: trouble", level: "warning" }]);
});

test("a different message notifies again", () => {
	const { reporting, notified, ui } = createHarness();
	reporting.notifyOnce(ui, "first", "warning");
	reporting.notifyOnce(ui, "second", "error");
	assert.deepEqual(notified, [
		{ message: "first", level: "warning" },
		{ message: "second", level: "error" },
	]);
});

test("a key event appends the typed payload", () => {
	const { reporting, appended } = createHarness();
	reporting.keyEvent("Voice-mode: key #1 removed (rejected)", "warning");
	assert.deepEqual(appended, [
		{
			customType: KEY_EVENT_TYPE,
			data: { message: "Voice-mode: key #1 removed (rejected)", level: "warning" },
		},
	]);
});
