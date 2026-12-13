/**
 * Mode policy: who talks to whom. Every branch on `mode` in the extension goes
 * through this module so the isolation rules are provable without a socket.
 */

export type VoiceMode = "s2t" | "t2s" | "s2s";

/** `s2t` and `s2s` open the microphone and the STT socket; `t2s` does not. */
export function listens(mode: VoiceMode): boolean {
	return mode !== "t2s";
}

/** `t2s` and `s2s` may speak; `s2t` never opens a TTS socket. */
export function speaks(mode: VoiceMode): boolean {
	return mode !== "s2t";
}

/**
 * Whether an assistant reply is spoken. `t2s` speaks every reply; `s2s` only
 * the replies to turns the user started by voice; `s2t` never speaks.
 */
export function speaksReply(mode: VoiceMode, voiceTurn: boolean): boolean {
	if (mode === "t2s") return true;
	if (mode === "s2s") return voiceTurn;
	return false;
}

/**
 * Where a mode rests after voice is turned on or the mode changes: listening
 * modes only open the microphone while the agent is idle.
 */
export function restingState(mode: VoiceMode, agentBusy: boolean): "listening" | "armed" {
	return listens(mode) && !agentBusy ? "listening" : "armed";
}

/** The event for `agent_settled`; `t2s` has no mic to re-arm. */
export function settleEvent(mode: VoiceMode): "settled" | null {
	return listens(mode) ? "settled" : null;
}

/** The event that ends speech: re-arm listening if the turn already settled and listening is allowed. */
export function speechEndEvent(
	mode: VoiceMode,
	settledDuringSpeech: boolean,
): "spoken-settled" | "spoken" {
	return listens(mode) && settledDuringSpeech ? "spoken-settled" : "spoken";
}
