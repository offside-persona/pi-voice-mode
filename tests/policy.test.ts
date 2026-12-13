import assert from "node:assert/strict";
import test from "node:test";
import {
	listens,
	restingState,
	settleEvent,
	speaks,
	speaksReply,
	speechEndEvent,
} from "../src/policy.ts";

test("s2t listens and never speaks", () => {
	assert.equal(listens("s2t"), true);
	assert.equal(speaks("s2t"), false);
});

test("t2s speaks and never listens", () => {
	assert.equal(listens("t2s"), false);
	assert.equal(speaks("t2s"), true);
});

test("s2s both listens and speaks", () => {
	assert.equal(listens("s2s"), true);
	assert.equal(speaks("s2s"), true);
});

test("s2t never speaks a reply, however the turn started", () => {
	assert.equal(speaksReply("s2t", true), false);
	assert.equal(speaksReply("s2t", false), false);
});

test("t2s speaks every reply regardless of how the turn started", () => {
	assert.equal(speaksReply("t2s", true), true);
	assert.equal(speaksReply("t2s", false), true);
});

test("s2s speaks only replies to a voice turn", () => {
	assert.equal(speaksReply("s2s", true), true);
	assert.equal(speaksReply("s2s", false), false);
});

test("only a listening mode re-arms when the agent settles", () => {
	assert.equal(settleEvent("s2t"), "settled");
	assert.equal(settleEvent("s2s"), "settled");
	assert.equal(settleEvent("t2s"), null);
});

test("speech that outlives the turn re-arms only where listening is allowed", () => {
	assert.equal(speechEndEvent("s2s", true), "spoken-settled");
	assert.equal(speechEndEvent("s2s", false), "spoken");
	assert.equal(speechEndEvent("s2t", true), "spoken-settled");
	assert.equal(speechEndEvent("t2s", true), "spoken");
	assert.equal(speechEndEvent("t2s", false), "spoken");
});

test("t2s rests armed whether or not the agent is busy", () => {
	assert.equal(restingState("t2s", false), "armed");
	assert.equal(restingState("t2s", true), "armed");
});

test("the listening modes listen only when the agent is idle", () => {
	assert.equal(restingState("s2t", false), "listening");
	assert.equal(restingState("s2s", false), "listening");
	assert.equal(restingState("s2t", true), "armed");
	assert.equal(restingState("s2s", true), "armed");
});
