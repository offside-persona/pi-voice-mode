import assert from "node:assert/strict";
import test from "node:test";
import { type ProbeOptions, probeKey } from "../src/deepgram/key-probe.ts";

const PROBE_OPTIONS: ProbeOptions = {
	url: "https://api.deepgram.com/v1/auth/token",
	timeoutMs: 3000,
};

function fakeFetch(response: { status: number; ok: boolean }): typeof fetch {
	return (async () => response) as unknown as typeof fetch;
}

test("a 200 response means the key is valid", async () => {
	assert.equal(await probeKey("abc", PROBE_OPTIONS, fakeFetch({ status: 200, ok: true })), "valid");
});

test("a 401 response means the key is rejected", async () => {
	assert.equal(
		await probeKey("abc", PROBE_OPTIONS, fakeFetch({ status: 401, ok: false })),
		"rejected",
	);
});

test("a 403 response means the key is rejected", async () => {
	assert.equal(
		await probeKey("abc", PROBE_OPTIONS, fakeFetch({ status: 403, ok: false })),
		"rejected",
	);
});

test("a 500 response is unknown", async () => {
	assert.equal(
		await probeKey("abc", PROBE_OPTIONS, fakeFetch({ status: 500, ok: false })),
		"unknown",
	);
});

test("a network failure is unknown", async () => {
	const failing = (async () => {
		throw new Error("offline");
	}) as unknown as typeof fetch;
	assert.equal(await probeKey("abc", PROBE_OPTIONS, failing), "unknown");
});

test("the probe sends the token header", async () => {
	let captured: { url: string; init?: RequestInit } | undefined;
	const recording = (async (url: string | URL | Request, init?: RequestInit) => {
		captured = { url: String(url), init };
		return { status: 200, ok: true };
	}) as unknown as typeof fetch;

	await probeKey("abc", PROBE_OPTIONS, recording);

	assert.ok(captured);
	assert.equal(captured.url, PROBE_OPTIONS.url);
	assert.equal(captured.init?.method, "GET");
	const headers = captured.init?.headers as Record<string, string>;
	assert.equal(headers.Authorization, "Token abc");
});

test("the probe hits the url it was given", async () => {
	const seen: string[] = [];
	const recording = (async (url: string | URL | Request) => {
		seen.push(String(url));
		return { status: 200, ok: true };
	}) as unknown as typeof fetch;

	await probeKey("abc", { ...PROBE_OPTIONS, url: "https://custom.test/v1/auth/token" }, recording);
	assert.deepEqual(seen, ["https://custom.test/v1/auth/token"]);
});
