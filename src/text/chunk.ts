/**
 * Chunking for text-to-speech: markdown-stripped prose is packed under
 * Deepgram's per-request character cap before each chunk gets its own socket.
 */

/** Split text into chunks of at most `maxChars`, preferring sentence boundaries. */
export function chunkText(text: string, maxChars: number): string[] {
	const normalized = text.replace(/\s+/g, " ").trim();
	if (normalized === "") return [];

	const chunks: string[] = [];
	let current = "";

	const flush = (): void => {
		if (current !== "") chunks.push(current);
		current = "";
	};

	/** Cut an over-long sentence at spaces, hard-slicing only when there is none. */
	const cut = (sentence: string): void => {
		let rest = sentence;
		while (rest.length > maxChars) {
			const window = rest.slice(0, maxChars);
			const space = window.lastIndexOf(" ");
			if (space > 0) {
				chunks.push(rest.slice(0, space));
				rest = rest.slice(space + 1);
			} else {
				chunks.push(window);
				rest = rest.slice(maxChars);
			}
		}
		const remainder = rest.trim();
		if (remainder !== "") current = remainder;
	};

	for (const sentence of normalized.split(/(?<=[.!?])\s+/)) {
		if (current !== "" && current.length + 1 + sentence.length <= maxChars) {
			current = `${current} ${sentence}`;
			continue;
		}
		flush();
		if (sentence.length > maxChars) cut(sentence);
		else current = sentence;
	}
	flush();
	return chunks;
}
