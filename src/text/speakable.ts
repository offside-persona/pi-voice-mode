/**
 * Turning an assistant message into something worth hearing.
 *
 * `assistantText` pulls the prose out of a pi message and `speakableText`
 * strips the markdown that sounds wrong when read aloud.
 */

/** Structural shape of the parts of a pi `AssistantMessage` this module reads. */
export interface AssistantMessageLike {
	role: string;
	content: unknown;
	stopReason?: string;
}

interface ContentPart {
	type?: unknown;
	text?: unknown;
}

/** Join the text parts of an assistant message; thinking and tool calls are dropped. */
export function assistantText(message: AssistantMessageLike): string {
	if (message.role !== "assistant") return "";
	if (message.stopReason === "aborted") return "";
	if (!Array.isArray(message.content)) return "";

	const parts: string[] = [];
	for (const part of message.content as ContentPart[]) {
		if (part?.type !== "text") continue;
		if (typeof part.text !== "string") continue;
		const trimmed = part.text.trim();
		if (trimmed === "") continue;
		parts.push(trimmed);
	}
	return parts.join("\n\n");
}

/** Strip markdown that reads badly aloud: code, links, markers and bare URLs. */
export function speakableText(markdown: string): string {
	let text = markdown.replace(/```[\s\S]*?```/g, " ");
	text = text.replace(/```[\s\S]*$/g, " ");
	text = text.replace(/\[([^\]]*)\]\([^)]*\)/g, "$1");
	text = text.replace(/`([^`]*)`/g, "$1");

	const lines: string[] = [];
	for (const raw of text.split("\n")) {
		const line = raw.trim();

		if (/^\|.*\|$/.test(line)) {
			const cells = line
				.split("|")
				.slice(1, -1)
				.map((cell) => cell.trim());
			const drop = cells.every((cell) => cell === "" || /^:?-{2,}:?$/.test(cell));
			if (!drop) {
				const kept = cells.filter((cell) => cell !== "");
				if (kept.length > 0) lines.push(kept.join(", "));
			}
			continue;
		}

		if (/^(-{3,}|\*{3,}|_{3,})$/.test(line)) continue;

		lines.push(
			line
				.replace(/^#{1,6}\s+/, "")
				.replace(/^(>\s?)+/, "")
				.replace(/^[-*+]\s+/, ""),
		);
	}

	return lines
		.join("\n")
		.replace(/\*/g, "")
		.replace(/https?:\/\/\S+/g, "")
		.replace(/\s+/g, " ")
		.trim();
}
