import assert from "node:assert/strict";
import test from "node:test";
import { marqueeLevels, PEAK_BLOCKS, rmsFromPcm16, rmsToBlock } from "../src/audio/meter.ts";

test("an empty buffer is silence", () => {
	assert.equal(rmsToBlock(rmsFromPcm16(Buffer.alloc(0))), "▁");
});

test("a zeroed buffer is silence", () => {
	assert.equal(rmsToBlock(rmsFromPcm16(Buffer.alloc(64))), "▁");
});

test("full-scale alternating samples reach the top block", () => {
	const buf = Buffer.alloc(64);
	for (let i = 0; i < 32; i++) {
		buf.writeInt16LE(i % 2 === 0 ? 32767 : -32768, i * 2);
	}
	assert.equal(rmsToBlock(rmsFromPcm16(buf)), "█");
});

test("louder audio maps to a block at least as tall as quieter audio", () => {
	const tone = (amplitude: number) => {
		const buf = Buffer.alloc(640);
		for (let i = 0; i < 320; i++) {
			buf.writeInt16LE(Math.round(Math.sin(i / 5) * amplitude * 32767), i * 2);
		}
		return buf;
	};
	const quiet = PEAK_BLOCKS.indexOf(rmsToBlock(rmsFromPcm16(tone(0.05))));
	const loud = PEAK_BLOCKS.indexOf(rmsToBlock(rmsFromPcm16(tone(0.6))));
	assert.ok(loud > quiet, `expected loud (${loud}) > quiet (${quiet})`);
});

test("the marquee band starts at the left edge", () => {
	assert.deepEqual(marqueeLevels(0, 6), [1, 1, 0, 0, 0, 0]);
});

test("the marquee band reaches the right edge", () => {
	assert.deepEqual(marqueeLevels(4, 6), [0, 0, 0, 0, 1, 1]);
});

test("the marquee band wraps from the right edge to the left", () => {
	assert.deepEqual(marqueeLevels(5, 6), [1, 0, 0, 0, 0, 1]);
});

test("the marquee repeats every cell count", () => {
	assert.deepEqual(marqueeLevels(6, 6), marqueeLevels(0, 6));
	assert.deepEqual(marqueeLevels(11, 6), marqueeLevels(5, 6));
});

test("the marquee is exactly two lit cells of the requested width", () => {
	for (const cells of [3, 6, 8]) {
		for (let frame = 0; frame < cells * 2; frame++) {
			const levels = marqueeLevels(frame, cells);
			assert.equal(levels.length, cells);
			assert.ok(levels.every((level) => level === 0 || level === 1));
			assert.equal(levels.filter((level) => level === 1).length, 2);
		}
	}
});
