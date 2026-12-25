export interface RegexMatch {
	index: number;
	end: number;
	text: string;
	groups: string[];
	namedGroups: Record<string, string>;
}

export interface RegexTestResult {
	ok: boolean;
	matches: RegexMatch[];
	truncated: boolean;
	timedOut?: boolean;
	error?: string;
}

const MAX_MATCHES = 1000;

export function runRegexMatch(pattern: string, flags: string, text: string): RegexTestResult {
	if (!pattern) {
		return { ok: true, matches: [], truncated: false };
	}

	let regex: RegExp;
	try {
		regex = new RegExp(pattern, flags);
	} catch (err) {
		return {
			ok: false,
			matches: [],
			truncated: false,
			error: err instanceof Error ? err.message : 'Invalid regular expression.'
		};
	}

	const matches: RegexMatch[] = [];
	let truncated = false;

	if (!regex.global) {
		const m = regex.exec(text);
		if (m) {
			matches.push({
				index: m.index,
				end: m.index + m[0].length,
				text: m[0],
				groups: m.slice(1).map((g) => g ?? ''),
				namedGroups: m.groups ? { ...m.groups } : {}
			});
		}
		return { ok: true, matches, truncated: false };
	}

	let m: RegExpExecArray | null;
	while ((m = regex.exec(text)) !== null) {
		matches.push({
			index: m.index,
			end: m.index + m[0].length,
			text: m[0],
			groups: m.slice(1).map((g) => g ?? ''),
			namedGroups: m.groups ? { ...m.groups } : {}
		});
		if (matches.length >= MAX_MATCHES) {
			truncated = true;
			break;
		}
		// Prevent infinite loop on zero-width matches.
		if (m[0].length === 0) {
			regex.lastIndex += 1;
		}
	}

	return { ok: true, matches, truncated };
}
