import type { DiagnosticError } from '../types';

export const MAX_TEXT_BYTES = 10 * 1024 * 1024; // 10 MB UTF-8 cap
export const WORKER_THRESHOLD_BYTES = 100 * 1024; // 100 KB

const encoder = new TextEncoder();

export function utf8Bytes(text: string): number {
	return encoder.encode(text).byteLength;
}

export function sortValueKeys(value: unknown): unknown {
	if (Array.isArray(value)) return value.map(sortValueKeys);
	if (value !== null && typeof value === 'object' && !(value instanceof Date)) {
		const sorted: Record<string, unknown> = {};
		for (const key of Object.keys(value as Record<string, unknown>).sort((a, b) =>
			a.localeCompare(b)
		)) {
			sorted[key] = sortValueKeys((value as Record<string, unknown>)[key]);
		}
		return sorted;
	}
	return value;
}

/** Converts a 0-based character offset in `text` to 1-based line and column. */
export function offsetToLineCol(text: string, offset: number): { line: number; column: number } {
	const clamped = Math.max(0, Math.min(offset, text.length));
	let line = 1;
	let lastBreak = -1;
	for (let i = 0; i < clamped; i += 1) {
		if (text.charCodeAt(i) === 10) {
			line += 1;
			lastBreak = i;
		}
	}
	return { line, column: clamped - lastBreak };
}

export function snippetForLine(text: string, line?: number): string | undefined {
	if (!line || line < 1) return undefined;
	const lines = text.split(/\r?\n/);
	const target = lines[line - 1];
	if (target === undefined) return undefined;
	return target.length > 160 ? `${target.slice(0, 160)}…` : target;
}

export function makeError(
	message: string,
	text: string,
	line?: number,
	column?: number
): DiagnosticError {
	return {
		message,
		line,
		column,
		snippet: snippetForLine(text, line)
	};
}

export function parseIndent(value: string | undefined): number | string {
	if (value === 'tab') return '\t';
	const parsed = Number(value);
	return Number.isFinite(parsed) && parsed > 0 ? Math.min(8, Math.floor(parsed)) : 2;
}

export function parseNumericIndent(value: string | undefined): number {
	const parsed = Number(value);
	return Number.isFinite(parsed) && parsed > 0 ? Math.min(8, Math.floor(parsed)) : 2;
}
