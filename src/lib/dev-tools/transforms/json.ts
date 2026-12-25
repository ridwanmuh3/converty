import type { DevTransformResult, DiagnosticError } from '../types';
import { makeError, offsetToLineCol, parseIndent, sortValueKeys } from './shared';

/**
 * Locates the first syntax error offset in malformed JSON when the JS engine
 * omits line/column info (modern V8 drops "at position N" on some errors).
 */
function findJsonErrorOffset(text: string): number | undefined {
	let i = 0;
	const n = text.length;
	const skipWs = () => {
		while (i < n && (text[i] === ' ' || text[i] === '\t' || text[i] === '\n' || text[i] === '\r')) {
			i += 1;
		}
	};
	const parseString = (): boolean => {
		if (text[i] !== '"') return false;
		i += 1;
		while (i < n) {
			const c = text[i];
			if (c === '\\') {
				i += 2;
				continue;
			}
			if (c === '"') {
				i += 1;
				return true;
			}
			if (c.charCodeAt(0) < 0x20) return false;
			i += 1;
		}
		return false;
	};
	const parseLiteral = (lit: string): boolean => {
		if (text.startsWith(lit, i)) {
			i += lit.length;
			return true;
		}
		return false;
	};
	const parseNumber = (): boolean => {
		const m = /^-?(?:0|[1-9]\d*)(?:\.\d+)?(?:[eE][+-]?\d+)?/.exec(text.slice(i));
		if (!m) return false;
		i += m[0].length;
		return true;
	};
	const parseValue = (): boolean => {
		skipWs();
		if (i >= n) return false;
		const c = text[i];
		if (c === '{') {
			i += 1;
			skipWs();
			if (text[i] === '}') {
				i += 1;
				return true;
			}
			while (i < n) {
				skipWs();
				if (!parseString()) return false;
				skipWs();
				if (text[i] !== ':') return false;
				i += 1;
				if (!parseValue()) return false;
				skipWs();
				if (text[i] === ',') {
					i += 1;
					continue;
				}
				if (text[i] === '}') {
					i += 1;
					return true;
				}
				return false;
			}
			return false;
		}
		if (c === '[') {
			i += 1;
			skipWs();
			if (text[i] === ']') {
				i += 1;
				return true;
			}
			while (i < n) {
				if (!parseValue()) return false;
				skipWs();
				if (text[i] === ',') {
					i += 1;
					continue;
				}
				if (text[i] === ']') {
					i += 1;
					return true;
				}
				return false;
			}
			return false;
		}
		if (c === '"') return parseString();
		if (c === 't') return parseLiteral('true');
		if (c === 'f') return parseLiteral('false');
		if (c === 'n') return parseLiteral('null');
		if (c === '-' || (c >= '0' && c <= '9')) return parseNumber();
		return false;
	};

	if (!parseValue()) return i;
	skipWs();
	if (i < n) return i;
	return undefined;
}

/** Extracts 1-based line and column from V8/SpiderMonkey/JavaScriptCore JSON.parse errors. */
export function parseJsonError(text: string, err: unknown): DiagnosticError {
	const raw = err instanceof Error ? err.message : 'Invalid JSON.';

	// V8: "... at position 42 (line 4 column 5)"
	const lineColMatch = raw.match(/line\s+(\d+)\s+column\s+(\d+)/i);
	if (lineColMatch) {
		return makeError(raw, text, Number(lineColMatch[1]), Number(lineColMatch[2]));
	}

	// Older V8: "... in JSON at position 42"
	const posMatch = raw.match(/position\s+(\d+)/i);
	if (posMatch) {
		const { line, column } = offsetToLineCol(text, Number(posMatch[1]));
		return makeError(raw, text, line, column);
	}

	// Firefox: "... at line 4 column 5 of the JSON data"
	const ffMatch = raw.match(/at line\s+(\d+)\s+column\s+(\d+)/i);
	if (ffMatch) {
		return makeError(raw, text, Number(ffMatch[1]), Number(ffMatch[2]));
	}

	// Modern V8 omits offsets on some errors; scan directly.
	const offset = findJsonErrorOffset(text);
	if (offset !== undefined) {
		const { line, column } = offsetToLineCol(text, offset);
		return makeError(raw, text, line, column);
	}

	return makeError(raw, text);
}

export function transformJson(
	input: string,
	options: Record<string, string>,
	action: 'format' | 'minify' | 'validate' = 'format'
): DevTransformResult {
	const trimmed = input.trim();
	if (!trimmed) {
		return {
			ok: false,
			output: '',
			outputExt: 'json',
			outputMime: 'application/json',
			notices: [],
			error: { message: 'Input is empty. Paste JSON or load a .json file.' }
		};
	}

	const escapeMode = options.escapeMode ?? 'none';
	const notices: string[] = [];

	if (escapeMode === 'escape') {
		try {
			// Verify input is valid JSON first, then stringify the trimmed/formatted text as a JSON string.
			const parsed = JSON.parse(trimmed);
			const source =
				action === 'minify'
					? JSON.stringify(parsed)
					: JSON.stringify(parsed, null, parseIndent(options.indent));
			return {
				ok: true,
				output: JSON.stringify(source),
				outputExt: 'txt',
				outputMime: 'text/plain',
				notices: ['Escaped as a JSON string literal.']
			};
		} catch (err) {
			return {
				ok: false,
				output: '',
				outputExt: 'txt',
				outputMime: 'text/plain',
				notices: [],
				error: parseJsonError(input, err)
			};
		}
	}

	if (escapeMode === 'unescape') {
		try {
			const candidate = trimmed.startsWith('"') ? trimmed : `"${trimmed}"`;
			const unescaped = JSON.parse(candidate);
			if (typeof unescaped !== 'string') {
				return {
					ok: false,
					output: '',
					outputExt: 'json',
					outputMime: 'application/json',
					notices: [],
					error: { message: 'Input is not an escaped JSON string literal.' }
				};
			}
			// If the unescaped string itself is valid JSON, format it cleanly.
			try {
				const inner = JSON.parse(unescaped);
				const data = options.sortKeys === 'asc' ? sortValueKeys(inner) : inner;
				const output =
					action === 'minify'
						? JSON.stringify(data)
						: JSON.stringify(data, null, parseIndent(options.indent));
				return {
					ok: true,
					output,
					outputExt: 'json',
					outputMime: 'application/json',
					notices: ['Unescaped string and formatted inner JSON.']
				};
			} catch {
				return {
					ok: true,
					output: unescaped,
					outputExt: 'txt',
					outputMime: 'text/plain',
					notices: ['Unescaped string literal (inner text is not valid JSON).']
				};
			}
		} catch (err) {
			return {
				ok: false,
				output: '',
				outputExt: 'json',
				outputMime: 'application/json',
				notices: [],
				error: parseJsonError(input, err)
			};
		}
	}

	let parsed: unknown;
	try {
		parsed = JSON.parse(input);
	} catch (err) {
		return {
			ok: false,
			output: '',
			outputExt: 'json',
			outputMime: 'application/json',
			notices: [],
			error: parseJsonError(input, err)
		};
	}

	const data = options.sortKeys === 'asc' ? sortValueKeys(parsed) : parsed;
	if (action === 'validate') {
		return {
			ok: true,
			output: JSON.stringify(data, null, parseIndent(options.indent)),
			outputExt: 'json',
			outputMime: 'application/json',
			notices: ['Valid RFC 8259 JSON.']
		};
	}

	const output =
		action === 'minify'
			? JSON.stringify(data)
			: JSON.stringify(data, null, parseIndent(options.indent));

	return {
		ok: true,
		output,
		outputExt: 'json',
		outputMime: 'application/json',
		notices
	};
}
