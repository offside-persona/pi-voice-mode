import assert from "node:assert/strict";
import test from "node:test";
import { nextState } from "../src/state.ts";

test("toggle starts listening from off", () => {
	assert.equal(nextState("off", "toggle"), "listening");
});

test("toggle stops listening", () => {
	assert.equal(nextState("listening", "toggle"), "off");
});

test("toggle stops a finalizing session", () => {
	assert.equal(nextState("finalizing", "toggle"), "off");
});

test("toggle stops an armed session", () => {
	assert.equal(nextState("armed", "toggle"), "off");
});

test("the stop phrase starts finalizing", () => {
	assert.equal(nextState("listening", "stop-phrase"), "finalizing");
});

test("the stop phrase is ignored while off", () => {
	assert.equal(nextState("off", "stop-phrase"), "off");
});

test("a successful send parks the session in armed", () => {
	assert.equal(nextState("finalizing", "send"), "armed");
});

test("an empty remainder resumes listening", () => {
	assert.equal(nextState("finalizing", "empty"), "listening");
});

test("settling re-arms an armed session", () => {
	assert.equal(nextState("armed", "settled"), "listening");
});

test("settling leaves an off session off", () => {
	assert.equal(nextState("off", "settled"), "off");
});

test("the first spoken message moves an armed session into speaking", () => {
	assert.equal(nextState("armed", "speak"), "speaking");
});

test("a second message keeps the session speaking", () => {
	assert.equal(nextState("speaking", "speak"), "speaking");
});

test("settling does not interrupt speech", () => {
	assert.equal(nextState("speaking", "settled"), "speaking");
});

test("speech that ends after settling re-arms listening", () => {
	assert.equal(nextState("speaking", "spoken-settled"), "listening");
});

test("speech that ends mid-turn waits for the agent in armed", () => {
	assert.equal(nextState("speaking", "spoken"), "armed");
});

test("toggle stops a speaking session", () => {
	assert.equal(nextState("speaking", "toggle"), "off");
});

test("the stop phrase is ignored while speaking", () => {
	assert.equal(nextState("speaking", "stop-phrase"), "speaking");
});

test("turning on a text-to-speech mode arms without listening", () => {
	assert.equal(nextState("off", "arm"), "armed");
});

test("arming a non-off session changes nothing", () => {
	assert.equal(nextState("listening", "arm"), "listening");
	assert.equal(nextState("armed", "arm"), "armed");
	assert.equal(nextState("speaking", "arm"), "speaking");
});

test("a message outside a voice turn does not start speaking", () => {
	assert.equal(nextState("listening", "speak"), "listening");
});
