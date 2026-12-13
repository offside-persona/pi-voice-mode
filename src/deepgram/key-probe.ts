/**
 * Deepgram auth probe. It runs before every turn-on and for `/voice status`,
 * because a WebSocket handshake never exposes its response — a rejected key and
 * a network failure look identical there.
 */

export type KeyVerdict = "valid" | "rejected" | "unknown";

/** Where and how long to probe. */
export interface ProbeOptions {
	url: string;
	timeoutMs: number;
}

/**
 * Ask Deepgram whether a key is accepted. Any ambiguity (other status, network
 * error, timeout) is `"unknown"` so the caller reports a connection failure
 * instead of disabling a key that may be fine.
 */
export async function probeKey(
	key: string,
	options: ProbeOptions,
	fetchImpl: typeof fetch = fetch,
): Promise<KeyVerdict> {
	try {
		const response = await fetchImpl(options.url, {
			method: "GET",
			headers: { Authorization: `Token ${key}` },
			signal: AbortSignal.timeout(options.timeoutMs),
		});
		if (response.status === 401 || response.status === 403) return "rejected";
		if (response.ok) return "valid";
		return "unknown";
	} catch {
		return "unknown";
	}
}
