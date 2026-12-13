import assert from "node:assert/strict";
import test from "node:test";
import { createPcmQueue } from "../src/audio/pcm-queue.ts";

test("an untouched queue flushes nothing", () => {
	assert.equal(createPcmQueue(10).flush(), null);
});

test("chunks flush in arrival order as one buffer", () => {
	const queue = createPcmQueue(10);
	queue.push(Buffer.from([1, 2]));
	queue.push(Buffer.from([3]));
	assert.deepEqual(queue.flush(), Buffer.from([1, 2, 3]));
});

test("flushing empties the queue", () => {
	const queue = createPcmQueue(10);
	queue.push(Buffer.from([1]));
	queue.flush();
	assert.equal(queue.flush(), null);
});

test("the oldest bytes are dropped beyond the cap", () => {
	const queue = createPcmQueue(4);
	queue.push(Buffer.from([1, 2]));
	queue.push(Buffer.from([3, 4, 5]));
	assert.deepEqual(queue.flush(), Buffer.from([2, 3, 4, 5]));
});
