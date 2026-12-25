import type { DevTransformResult } from '../types';
import { parseJsonError } from './json';
import { makeError, parseIndent } from './shared';

const UTF8_BOM = '\uFEFF';

function resolveDelimiter(option: string | undefined): string {
	if (option === ';') return ';';
	if (option === 'tab' || option === '\t') return '\t';
	return ',';
}

/** Pure-TS RFC 4180 CSV parser returning rows of strings, or throws with line/col. */
export function parseCsv(
	input: string,
	delimiter = ','
): { rows: string[][]; error?: { message: string; line: number; column: number } } {
	const text = input.startsWith(UTF8_BOM) ? input.slice(1) : input;
	const rows: string[][] = [];
	let row: string[] = [];
	let field = '';
	let inQuotes = false;
	let line = 1;
	let col = 1;
	let quoteStartLine = 1;
	let quoteStartCol = 1;

	for (let i = 0; i < text.length; i += 1) {
		const ch = text[i];

		if (inQuotes) {
			if (ch === '"') {
				if (text[i + 1] === '"') {
					field += '"';
					i += 1;
					col += 2;
				} else {
					inQuotes = false;
					col += 1;
				}
			} else {
				field += ch;
				if (ch === '\n') {
					line += 1;
					col = 1;
				} else {
					col += 1;
				}
			}
			continue;
		}

		if (ch === '"') {
			if (field.length > 0) {
				return {
					rows,
					error: {
						message: 'Unexpected quote inside unquoted field.',
						line,
						column: col
					}
				};
			}
			inQuotes = true;
			quoteStartLine = line;
			quoteStartCol = col;
			col += 1;
		} else if (ch === delimiter) {
			row.push(field);
			field = '';
			col += 1;
		} else if (ch === '\r') {
			row.push(field);
			rows.push(row);
			row = [];
			field = '';
			if (text[i + 1] === '\n') i += 1;
			line += 1;
			col = 1;
		} else if (ch === '\n') {
			row.push(field);
			rows.push(row);
			row = [];
			field = '';
			line += 1;
			col = 1;
		} else {
			field += ch;
			col += 1;
		}
	}

	if (inQuotes) {
		return {
			rows,
			error: {
				message: 'Unterminated quoted field.',
				line: quoteStartLine,
				column: quoteStartCol
			}
		};
	}

	if (field.length > 0 || row.length > 0) {
		row.push(field);
		rows.push(row);
	}

	return { rows };
}

function escapeCsvCell(value: string, delimiter: string): string {
	const needsQuotes =
		value.includes(delimiter) ||
		value.includes('"') ||
		value.includes('\n') ||
		value.includes('\r');
	if (!needsQuotes) return value;
	return `"${value.replace(/"/g, '""')}"`;
}

function flattenObject(
	obj: Record<string, unknown>,
	prefix: string,
	out: Record<string, unknown>,
	notices: Set<string>
): void {
	for (const [key, val] of Object.entries(obj)) {
		const path = prefix ? `${prefix}.${key}` : key;
		if (val !== null && typeof val === 'object' && !Array.isArray(val)) {
			flattenObject(val as Record<string, unknown>, path, out, notices);
		} else if (Array.isArray(val)) {
			notices.add('Nested arrays were serialised as JSON strings inside CSV cells.');
			out[path] = JSON.stringify(val);
		} else {
			out[path] = val;
		}
	}
}

function inferCell(raw: string): unknown {
	if (raw === '') return null;
	if (raw === 'true') return true;
	if (raw === 'false') return false;
	if (raw === 'null') return null;
	if (/^-?(?:0|[1-9]\d*)(?:\.\d+)?(?:[eE][+-]?\d+)?$/.test(raw)) {
		const num = Number(raw);
		if (Number.isFinite(num)) return num;
	}
	return raw;
}

function cellToString(val: unknown): string {
	if (val === null || val === undefined) return '';
	if (typeof val === 'object') return JSON.stringify(val);
	return String(val);
}

export function transformJsonCsv(
	input: string,
	options: Record<string, string>
): DevTransformResult {
	const direction = options.direction === 'csv-to-json' ? 'csv-to-json' : 'json-to-csv';
	const delimiter = resolveDelimiter(options.delimiter);
	const includeHeader = (options.header ?? 'on') !== 'off';

	if (!input.trim()) {
		return {
			ok: false,
			output: '',
			outputExt: direction === 'csv-to-json' ? 'json' : 'csv',
			outputMime: direction === 'csv-to-json' ? 'application/json' : 'text/csv',
			notices: [],
			error: {
				message:
					direction === 'csv-to-json'
						? 'Input is empty. Paste CSV or load a .csv file.'
						: 'Input is empty. Paste a JSON array or load a .json file.'
			}
		};
	}

	if (direction === 'csv-to-json') {
		const { rows, error } = parseCsv(input, delimiter);
		if (error) {
			return {
				ok: false,
				output: '',
				outputExt: 'json',
				outputMime: 'application/json',
				notices: [],
				error: makeError(error.message, input, error.line, error.column)
			};
		}

		// Drop trailing completely empty line caused by final newline.
		const filtered = rows.filter(
			(r, idx) => idx < rows.length - 1 || r.some((cell) => cell.length > 0)
		);
		if (filtered.length === 0) {
			return {
				ok: true,
				output: '[]',
				outputExt: 'json',
				outputMime: 'application/json',
				notices: ['No rows found in CSV input.']
			};
		}

		const infer = (options.inferTypes ?? 'on') === 'on';
		const notices: string[] = [];
		let headers: string[];
		let dataRows: string[][];

		if (includeHeader) {
			headers = filtered[0].map((h, idx) => h.trim() || `column_${idx + 1}`);
			dataRows = filtered.slice(1);
		} else {
			const maxCols = filtered.reduce((m, r) => Math.max(m, r.length), 0);
			headers = Array.from({ length: maxCols }, (_, i) => `column_${i + 1}`);
			dataRows = filtered;
		}

		let mismatched = false;
		const records = dataRows.map((cells) => {
			if (cells.length !== headers.length) mismatched = true;
			const record: Record<string, unknown> = {};
			for (let i = 0; i < headers.length; i += 1) {
				const raw = cells[i] ?? '';
				record[headers[i]] = infer ? inferCell(raw) : raw;
			}
			return record;
		});

		if (mismatched) {
			notices.push('Some rows had fewer or more columns than the header row.');
		}

		return {
			ok: true,
			output: JSON.stringify(records, null, parseIndent(options.indent)),
			outputExt: 'json',
			outputMime: 'application/json',
			notices
		};
	}

	// JSON -> CSV
	let parsed: unknown;
	try {
		parsed = JSON.parse(input);
	} catch (err) {
		return {
			ok: false,
			output: '',
			outputExt: 'csv',
			outputMime: 'text/csv',
			notices: [],
			error: parseJsonError(input, err)
		};
	}

	const notices = new Set<string>();
	let rows: unknown[];
	if (Array.isArray(parsed)) {
		rows = parsed;
	} else if (parsed !== null && typeof parsed === 'object') {
		rows = [parsed];
		notices.add('Single JSON object was wrapped as a one-row CSV.');
	} else {
		return {
			ok: false,
			output: '',
			outputExt: 'csv',
			outputMime: 'text/csv',
			notices: [],
			error: {
				message: 'JSON → CSV expects an array of objects (or a single object).'
			}
		};
	}

	if (rows.length === 0) {
		return {
			ok: true,
			output: '',
			outputExt: 'csv',
			outputMime: 'text/csv',
			notices: ['Empty JSON array produced an empty CSV.']
		};
	}

	const flatten = (options.flatten ?? 'dot') === 'dot';
	const normalised = rows.map((entry) => {
		if (entry !== null && typeof entry === 'object' && !Array.isArray(entry)) {
			if (!flatten) {
				const flat: Record<string, unknown> = {};
				for (const [k, v] of Object.entries(entry as Record<string, unknown>)) {
					if (v !== null && typeof v === 'object') {
						notices.add('Nested objects or arrays were serialised as JSON strings inside cells.');
					}
					flat[k] = v;
				}
				return flat;
			}
			const flat: Record<string, unknown> = {};
			flattenObject(entry as Record<string, unknown>, '', flat, notices);
			return flat;
		}
		notices.add('Primitive or array items were placed under the "value" column.');
		return { value: entry };
	});

	const headers: string[] = [];
	const seen = new Set<string>();
	for (const record of normalised) {
		for (const key of Object.keys(record)) {
			if (!seen.has(key)) {
				seen.add(key);
				headers.push(key);
			}
		}
	}

	const lines: string[] = [];
	if (includeHeader) {
		lines.push(headers.map((h) => escapeCsvCell(h, delimiter)).join(delimiter));
	}
	for (const record of normalised) {
		lines.push(
			headers.map((h) => escapeCsvCell(cellToString(record[h]), delimiter)).join(delimiter)
		);
	}

	const prefix = options.bom === 'on' ? UTF8_BOM : '';
	return {
		ok: true,
		output: `${prefix}${lines.join('\n')}`,
		outputExt: delimiter === '\t' ? 'tsv' : 'csv',
		outputMime: delimiter === '\t' ? 'text/tab-separated-values' : 'text/csv',
		notices: [...notices]
	};
}
