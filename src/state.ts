export type VoiceState = "off" | "armed" | "listening" | "finalizing" | "speaking";

export type VoiceEvent =
	| "toggle"
	| "arm"
	| "stop-phrase"
	| "send"
	| "empty"
	| "send-failed"
	| "settled"
	| "speak"
	| "spoken"
	| "spoken-settled";

/** Pure transition table; unlisted state/event pairs are no-ops. */
export function nextState(state: VoiceState, event: VoiceEvent): VoiceState {
	switch (event) {
		case "toggle":
			return state === "off" ? "listening" : "off";
		case "arm":
			return state === "off" ? "armed" : state;
		case "stop-phrase":
			return state === "listening" ? "finalizing" : state;
		case "send":
			return state === "finalizing" ? "armed" : state;
		case "empty":
			return state === "finalizing" ? "listening" : state;
		case "send-failed":
			return state === "finalizing" ? "off" : state;
		case "settled":
			return state === "armed" ? "listening" : state;
		case "speak":
			return state === "armed" ? "speaking" : state;
		case "spoken":
			return state === "speaking" ? "armed" : state;
		case "spoken-settled":
			return state === "speaking" ? "listening" : state;
	}
	return state;
}
