export interface TranscriptSnapshot {
	/** Text that was already in the editor when listening started. */
	base: string;
	/** Finalized transcript segments, in arrival order. */
	finals: string[];
	/** Not-yet-finalized transcript tail. */
	interim: string;
}

/** Join the non-empty, trimmed parts with a single space. */
function join(parts: readonly string[]): string {
	return parts
		.map((part) => part.trim())
		.filter((part) => part.length > 0)
		.join(" ");
}

/** Everything Deepgram has finalized so far — what the stop phrase matches against. */
export function committedText(snapshot: TranscriptSnapshot): string {
	return join([snapshot.base, ...snapshot.finals]);
}

/** The live editor view: committed text plus the interim tail. */
export function composeEditorText(snapshot: TranscriptSnapshot): string {
	return join([snapshot.base, ...snapshot.finals, snapshot.interim]);
}
