export interface StopMatch {
	matched: boolean;
	remainder: string;
}

interface Token {
	/** Lowercased token text, used for comparison. */
	low: string;
	/** Offset of the token's first character in the source string. */
	start: number;
}

/** A token is a maximal run of ASCII letters, digits and apostrophes. */
const TOKEN_PATTERN = /[a-z0-9']+/gi;

function tokenize(text: string): Token[] {
	const tokens: Token[] = [];
	for (const match of text.matchAll(TOKEN_PATTERN)) {
		tokens.push({ low: match[0].toLowerCase(), start: match.index ?? 0 });
	}
	return tokens;
}

/**
 * Match `phrase` against the trailing words of `text`, ignoring case and
 * punctuation. Earlier words are never matched, and on success the remainder
 * keeps the original casing and punctuation of everything before the phrase.
 */
export function matchStopPhrase(text: string, phrase: string): StopMatch {
	const noMatch: StopMatch = { matched: false, remainder: text.trim() };
	const phraseTokens = tokenize(phrase);
	const textTokens = tokenize(text);
	if (phraseTokens.length === 0) return noMatch;
	if (textTokens.length < phraseTokens.length) return noMatch;

	const offset = textTokens.length - phraseTokens.length;
	for (let i = 0; i < phraseTokens.length; i++) {
		if (textTokens[offset + i].low !== phraseTokens[i].low) return noMatch;
	}

	const firstMatched = textTokens[offset];
	return {
		matched: true,
		remainder: text.slice(0, firstMatched.start).trim(),
	};
}
