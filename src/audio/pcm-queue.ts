export interface PcmQueue {
	push(chunk: Buffer): void;
	flush(): Buffer | null;
}

/**
 * Bounded FIFO of PCM chunks. When the total exceeds `maxBytes` the oldest
 * bytes are dropped, so a slow socket never grows the buffer without limit.
 */
export function createPcmQueue(maxBytes: number): PcmQueue {
	let chunks: Buffer[] = [];
	let total = 0;

	return {
		push(chunk: Buffer): void {
			if (chunk.length === 0) return;
			chunks.push(chunk);
			total += chunk.length;
			while (total > maxBytes && chunks.length > 0) {
				const first = chunks[0];
				const excess = total - maxBytes;
				if (first.length <= excess) {
					chunks.shift();
					total -= first.length;
				} else {
					chunks[0] = first.subarray(excess);
					total -= excess;
				}
			}
		},

		flush(): Buffer | null {
			if (chunks.length === 0) return null;
			const merged = Buffer.concat(chunks, total);
			chunks = [];
			total = 0;
			return merged;
		},
	};
}
