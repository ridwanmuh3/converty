import type { DevTransformResult, DiagnosticError } from '../types';
import { parseJsonError } from './json';
import { makeError, parseNumericIndent, sortValueKeys } from './shared';

interface YamlLinePos {
	line?: number;
	col?: number;
}

function parseYamlError(text: string, err: unknown): DiagnosticError {
	if (err && typeof err === 'object') {
		const candidate = err as { message?: string; linePos?: YamlLinePos[] };
		const pos = candidate.linePos?.[0];
		return makeError(candidate.message ?? 'Invalid YAML.', text, pos?.line, pos?.col);
	}
	return makeError('Invalid YAML.', text);
}

function resolveQuotes(style: string | undefined): {
	defaultStringType?: 'PLAIN' | 'QUOTE_SINGLE' | 'QUOTE_DOUBLE';
	singleQuote?: boolean | null;
} {
	if (style === 'single') return { singleQuote: true, defaultStringType: 'QUOTE_SINGLE' };
	if (style === 'double') return { singleQuote: false, defaultStringType: 'QUOTE_DOUBLE' };
	return { singleQuote: null };
}

export async function transformYamlFormat(
	input: string,
	options: Record<string, string>
): Promise<DevTransformResult> {
	if (!input.trim()) {
		return {
			ok: false,
			output: '',
			outputExt: 'yaml',
			outputMime: 'text/yaml',
			notices: [],
			error: { message: 'Input is empty. Paste YAML or load a .yaml file.' }
		};
	}

	const yaml = await import('yaml');
	const indent = parseNumericIndent(options.indent);
	const lineWidth = Number(options.lineWidth ?? 80);
	const { singleQuote, defaultStringType } = resolveQuotes(options.quotes);
	const sortKeys = options.sortKeys === 'asc';

	const docs = yaml.parseAllDocuments(input, { schema: 'core' });
	for (const doc of docs) {
		if (doc.errors.length > 0) {
			return {
				ok: false,
				output: '',
				outputExt: 'yaml',
				outputMime: 'text/yaml',
				notices: [],
				error: parseYamlError(input, doc.errors[0])
			};
		}
	}

	const notices: string[] = [];
	const stringifyOpts = {
		indent,
		lineWidth: Number.isFinite(lineWidth) ? lineWidth : 80,
		singleQuote,
		defaultStringType,
		sortMapEntries: sortKeys
	};

	const rendered = docs.map((doc) => {
		if (sortKeys) {
			const data = sortValueKeys(doc.toJS());
			return yaml.stringify(data, stringifyOpts).trimEnd();
		}
		return doc.toString(stringifyOpts).trimEnd();
	});

	if (docs.some((d) => d.warnings.length > 0)) {
		notices.push(docs.flatMap((d) => d.warnings.map((w) => w.message))[0]);
	}

	return {
		ok: true,
		output: rendered.join('\n---\n') + '\n',
		outputExt: 'yaml',
		outputMime: 'text/yaml',
		notices
	};
}

export async function transformJsonYaml(
	input: string,
	options: Record<string, string>
): Promise<DevTransformResult> {
	const direction = options.direction === 'yaml-to-json' ? 'yaml-to-json' : 'json-to-yaml';
	const indent = parseNumericIndent(options.indent);
	const sortKeys = options.sortKeys === 'asc';

	if (!input.trim()) {
		return {
			ok: false,
			output: '',
			outputExt: direction === 'yaml-to-json' ? 'json' : 'yaml',
			outputMime: direction === 'yaml-to-json' ? 'application/json' : 'text/yaml',
			notices: [],
			error: {
				message:
					direction === 'yaml-to-json'
						? 'Input is empty. Paste YAML or load a .yaml file.'
						: 'Input is empty. Paste JSON or load a .json file.'
			}
		};
	}

	const yaml = await import('yaml');

	if (direction === 'json-to-yaml') {
		let parsed: unknown;
		try {
			parsed = JSON.parse(input);
		} catch (err) {
			return {
				ok: false,
				output: '',
				outputExt: 'yaml',
				outputMime: 'text/yaml',
				notices: [],
				error: parseJsonError(input, err)
			};
		}

		const data = sortKeys ? sortValueKeys(parsed) : parsed;
		const output = yaml.stringify(data, {
			indent,
			lineWidth: 80,
			sortMapEntries: sortKeys
		});

		return {
			ok: true,
			output,
			outputExt: 'yaml',
			outputMime: 'text/yaml',
			notices: []
		};
	}

	// YAML -> JSON
	const docs = yaml.parseAllDocuments(input, { schema: 'core' });
	for (const doc of docs) {
		if (doc.errors.length > 0) {
			return {
				ok: false,
				output: '',
				outputExt: 'json',
				outputMime: 'application/json',
				notices: [],
				error: parseYamlError(input, doc.errors[0])
			};
		}
	}

	const notices: string[] = [];
	if (/(^|\s)#/.test(input)) {
		notices.push('YAML comments are not supported in JSON and were removed.');
	}

	const multiDoc = (options.multiDoc ?? 'on') === 'on';
	const values = docs.map((doc) => doc.toJS());
	let payload: unknown;
	if (values.length > 1) {
		if (multiDoc) {
			payload = values;
			notices.push(`Converted ${values.length} YAML documents into a JSON array.`);
		} else {
			payload = values[0];
			notices.push(`Input has ${values.length} YAML documents; only the first was converted.`);
		}
	} else {
		payload = values[0];
	}

	const data = sortKeys ? sortValueKeys(payload) : payload;
	return {
		ok: true,
		output: JSON.stringify(data, null, indent),
		outputExt: 'json',
		outputMime: 'application/json',
		notices
	};
}
