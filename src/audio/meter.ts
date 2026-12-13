import { METER_CEILING_DB, METER_FLOOR_DB } from "../constants.ts";

export const PEAK_BLOCKS = ["▁", "▂", "▃", "▄", "▅", "▆", "▇", "█"];

/** Compute normalized RMS (0..1) over a buffer of signed 16-bit little-endian PCM samples. */
export function rmsFromPcm16(buf: Buffer): number {
	const sampleCount = Math.floor(buf.length / 2);
	if (sampleCount === 0) return 0;
	let sumSquares = 0;
	for (let i = 0; i < sampleCount * 2; i += 2) {
		const sample = buf.readInt16LE(i);
		sumSquares += sample * sample;
	}
	return Math.sqrt(sumSquares / sampleCount) / 32768;
}

/** Map a normalized RMS value to one of PEAK_BLOCKS by converting to dB and clamping into the visible range. */
export function rmsToBlock(rms: number): string {
	if (rms <= 0) return PEAK_BLOCKS[0];
	const db = 20 * Math.log10(rms);
	const t = Math.max(0, Math.min(1, (db - METER_FLOOR_DB) / (METER_CEILING_DB - METER_FLOOR_DB)));
	const index = Math.floor(t * (PEAK_BLOCKS.length - 1));
	return PEAK_BLOCKS[index];
}

/**
 * A synthetic two-cell band sweeping a `cells`-wide row, one cell per frame.
 * Used where there is no audio level to show (finalizing, speaking) but the
 * row must still look alive.
 */
export function marqueeLevels(frame: number, cells: number): number[] {
	const levels = new Array<number>(cells).fill(0);
	if (cells <= 0) return levels;
	const start = ((frame % cells) + cells) % cells;
	levels[start] = 1;
	levels[(start + 1) % cells] = 1;
	return levels;
}
