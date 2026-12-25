import type { DevFormat, DevTransformResult, DiagnosticError } from '../types';
import { parseJsonError } from './json';
import { makeError, parseNumericIndent, sortValueKeys } from './shared';

function parseTomlError(text: string, err: unknown): DiagnosticError {
	if (err && typeof err === 'object') {
		const candidate = err as { message?: string; line?: number; col?: number; column?: number };
		const line = typeof candidate.line === 'number' ? candidate.line : undefined;
		const col =
			typeof candidate.col === 'number'
				? candidate.col
				: typeof candidate.column === 'number'
					? candidate.column
					: undefined;
		return makeError(candidate.message ?? 'Invalid TOML.', text, line, col);
	}
	return makeError('Invalid TOML.', text);
}

/** TOML has no null type; recursively strip null object properties and undefined values. */
function stripNullsForToml(value: unknown, notices: Set<string>): unknown {
	if (Array.isArray(value)) {
		const out: unknown[] = [];
		for (const item of value) {
			if (item === null || item === undefined) {
				notices.add('TOML has no null value — null entries inside arrays were omitted.');
				continue;
			}
			out.push(stripNullsForToml(item, notices));
		}
		return out;
	}
	if (value !== null && typeof value === 'object' && !(value instanceof Date)) {
		const out: Record<string, unknown> = {};
		for (const [key, val] of Object.entries(value as Record<string, unknown>)) {
			if (val === null || val === undefined) {
				notices.add('TOML has no null value — keys with null values were omitted.');
				continue;
			}
			out[key] = stripNullsForToml(val, notices);
		}
		return out;
	}
	return value;
}

const MIME_BY_FORMAT: Record<Exclude<DevFormat, 'csv'>, string> = {
	json: 'application/json',
	yaml: 'text/yaml',
	toml: 'application/toml'
};

export async function transformTomlConverter(
	input: string,
	options: Record<string, string>
): Promise<DevTransformResult> {
	const from = (['toml', 'json', 'yaml'].includes(options.from) ? options.from : 'toml') as Exclude<
		DevFormat,
		'csv'
	>;
	const to = (['toml', 'json', 'yaml'].includes(options.to) ? options.to : 'json') as Exclude<
		DevFormat,
		'csv'
	>;
	const indent = parseNumericIndent(options.indent);
	const sortKeys = options.sortKeys === 'asc';

	if (!input.trim()) {
		return {
			ok: false,
			output: '',
			outputExt: to,
			outputMime: MIME_BY_FORMAT[to],
			notices: [],
			error: { message: `Input is empty. Paste ${from.toUpperCase()} or load a .${from} file.` }
		};
	}

	const notices = new Set<string>();
	let parsed: unknown;

	if (from === 'toml') {
		const toml = await import('smol-toml');
		try {
			parsed = toml.parse(input);
		} catch (err) {
			return {
				ok: false,
				output: '',
				outputExt: to,
				outputMime: MIME_BY_FORMAT[to],
				notices: [],
				error: parseTomlError(input, err)
			};
		}
		if (to !== 'toml' && /^\s*#/m.test(input)) {
			notices.add('Comments are not preserved across format conversions.');
		}
	} else if (from === 'json') {
		try {
			parsed = JSON.parse(input);
		} catch (err) {
			return {
				ok: false,
				output: '',
				outputExt: to,
				outputMime: MIME_BY_FORMAT[to],
				notices: [],
				error: parseJsonError(input, err)
			};
		}
	} else {
		const yaml = await import('yaml');
		const doc = yaml.parseDocument(input, { schema: 'core' });
		if (doc.errors.length > 0) {
			const first = doc.errors[0] as {
				message?: string;
				linePos?: Array<{ line?: number; col?: number }>;
			};
			const pos = first.linePos?.[0];
			return {
				ok: false,
				output: '',
				outputExt: to,
				outputMime: MIME_BY_FORMAT[to],
				notices: [],
				error: makeError(first.message ?? 'Invalid YAML.', input, pos?.line, pos?.col)
			};
		}
		if (to !== 'yaml' && /(^|\s)#/.test(input)) {
			notices.add('Comments are not preserved across format conversions.');
		}
		parsed = doc.toJS();
	}

	const ordered = sortKeys ? sortValueKeys(parsed) : parsed;

	if (to === 'json') {
		return {
			ok: true,
			output: JSON.stringify(ordered, null, indent),
			outputExt: 'json',
			outputMime: 'application/json',
			notices: [...notices]
		};
	}

	if (to === 'yaml') {
		const yaml = await import('yaml');
		return {
			ok: true,
			output: yaml.stringify(ordered, {
				indent,
				lineWidth: 80,
				sortMapEntries: sortKeys
			}),
			outputExt: 'yaml',
			outputMime: 'text/yaml',
			notices: [...notices]
		};
	}

	// -> TOML
	if (ordered === null || typeof ordered !== 'object' || Array.isArray(ordered)) {
		return {
			ok: false,
			output: '',
			outputExt: 'toml',
			outputMime: 'application/toml',
			notices: [],
			error: {
				message: 'TOML root must be a table (object), not a bare array or primitive value.'
			}
		};
	}

	const toml = await import('smol-toml');
	const cleaned = stripNullsForToml(ordered, notices) as Record<string, unknown>;
	try {
		return {
			ok: true,
			output: toml.stringify(cleaned),
			outputExt: 'toml',
			outputMime: 'application/toml',
			notices: [...notices]
		};
	} catch (err) {
		return {
			ok: false,
			output: '',
			outputExt: 'toml',
			outputMime: 'application/toml',
			notices: [...notices],
			error: parseTomlError(input, err)
		};
	}
}
