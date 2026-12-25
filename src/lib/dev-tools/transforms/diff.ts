import { parseJsonError } from './json';
import type { DiagnosticError } from '../types';

export type DiffFormat = 'auto' | 'json' | 'yaml';
export type DiffKind = 'added' | 'removed' | 'changed';

export interface DiffEntry {
	path: string;
	kind: DiffKind;
	before?: unknown;
	after?: unknown;
}

export interface SemanticDiffResult {
	ok: boolean;
	diffs: DiffEntry[];
	summary: { added: number; removed: number; changed: number; total: number };
	detectedFormat: 'json' | 'yaml';
	error?: { side: 'left' | 'right'; detail: DiagnosticError };
}

async function parseSide(
	text: string,
	format: DiffFormat
): Promise<
	{ ok: true; value: unknown; detected: 'json' | 'yaml' } | { ok: false; detail: DiagnosticError }
> {
	const trimmed = text.trim();
	if (!trimmed) {
		return { ok: false, detail: { message: 'Input is empty.' } };
	}

	const tryJson =
		format === 'json' ||
		(format === 'auto' && (trimmed.startsWith('{') || trimmed.startsWith('[')));

	if (tryJson) {
		try {
			return { ok: true, value: JSON.parse(text), detected: 'json' };
		} catch (err) {
			if (format === 'json') {
				return { ok: false, detail: parseJsonError(text, err) };
			}
			// Auto mode falls through to YAML.
		}
	}

	const yaml = await import('yaml');
	const doc = yaml.parseDocument(text, { schema: 'core' });
	if (doc.errors.length > 0) {
		const first = doc.errors[0] as {
			message?: string;
			linePos?: Array<{ line?: number; col?: number }>;
		};
		const pos = first.linePos?.[0];
		return {
			ok: false,
			detail: {
				message: first.message ?? 'Invalid YAML.',
				line: pos?.line,
				column: pos?.col
			}
		};
	}
	return { ok: true, value: doc.toJS(), detected: 'yaml' };
}

function formatChildPath(parent: string, key: string): string {
	const safe = /^[a-zA-Z_$][a-zA-Z0-9_$]*$/.test(key) ? `.${key}` : `[${JSON.stringify(key)}]`;
	return parent === '$' ? `$${safe}` : `${parent}${safe}`;
}

function collectDiffs(
	left: unknown,
	right: unknown,
	path: string,
	diffs: DiffEntry[],
	ignoreArrayOrder: boolean
): void {
	if (Object.is(left, right)) return;

	const leftIsArr = Array.isArray(left);
	const rightIsArr = Array.isArray(right);
	if (leftIsArr && rightIsArr) {
		const a = ignoreArrayOrder
			? [...left].sort((x, y) => JSON.stringify(x).localeCompare(JSON.stringify(y)))
			: left;
		const b = ignoreArrayOrder
			? [...right].sort((x, y) => JSON.stringify(x).localeCompare(JSON.stringify(y)))
			: right;
		const maxLen = Math.max(a.length, b.length);
		for (let i = 0; i < maxLen; i += 1) {
			const childPath = `${path}[${i}]`;
			if (i >= a.length) {
				diffs.push({ path: childPath, kind: 'added', after: b[i] });
			} else if (i >= b.length) {
				diffs.push({ path: childPath, kind: 'removed', before: a[i] });
			} else {
				collectDiffs(a[i], b[i], childPath, diffs, ignoreArrayOrder);
			}
		}
		return;
	}

	const leftIsObj = left !== null && typeof left === 'object' && !leftIsArr;
	const rightIsObj = right !== null && typeof right === 'object' && !rightIsArr;
	if (leftIsObj && rightIsObj) {
		const lObj = left as Record<string, unknown>;
		const rObj = right as Record<string, unknown>;
		const keys = [...new Set([...Object.keys(lObj), ...Object.keys(rObj)])].sort((x, y) =>
			x.localeCompare(y)
		);
		for (const key of keys) {
			const inLeft = Object.prototype.hasOwnProperty.call(lObj, key);
			const inRight = Object.prototype.hasOwnProperty.call(rObj, key);
			const childPath = formatChildPath(path, key);
			if (!inLeft && inRight) {
				diffs.push({ path: childPath, kind: 'added', after: rObj[key] });
			} else if (inLeft && !inRight) {
				diffs.push({ path: childPath, kind: 'removed', before: lObj[key] });
			} else {
				collectDiffs(lObj[key], rObj[key], childPath, diffs, ignoreArrayOrder);
			}
		}
		return;
	}

	diffs.push({ path, kind: 'changed', before: left, after: right });
}

export async function runSemanticDiff(
	leftText: string,
	rightText: string,
	options: { format?: DiffFormat; ignoreArrayOrder?: boolean } = {}
): Promise<SemanticDiffResult> {
	const format = options.format ?? 'auto';
	const left = await parseSide(leftText, format);
	if (!left.ok) {
		return {
			ok: false,
			diffs: [],
			summary: { added: 0, removed: 0, changed: 0, total: 0 },
			detectedFormat: format === 'yaml' ? 'yaml' : 'json',
			error: { side: 'left', detail: left.detail }
		};
	}

	const right = await parseSide(rightText, format);
	if (!right.ok) {
		return {
			ok: false,
			diffs: [],
			summary: { added: 0, removed: 0, changed: 0, total: 0 },
			detectedFormat: left.detected,
			error: { side: 'right', detail: right.detail }
		};
	}

	const diffs: DiffEntry[] = [];
	collectDiffs(left.value, right.value, '$', diffs, Boolean(options.ignoreArrayOrder));

	let added = 0;
	let removed = 0;
	let changed = 0;
	for (const d of diffs) {
		if (d.kind === 'added') added += 1;
		else if (d.kind === 'removed') removed += 1;
		else changed += 1;
	}

	return {
		ok: true,
		diffs,
		summary: { added, removed, changed, total: diffs.length },
		detectedFormat: left.detected
	};
}

export function formatDiffValue(value: unknown): string {
	if (value === undefined) return '—';
	if (typeof value === 'string') return JSON.stringify(value);
	return JSON.stringify(value);
}
