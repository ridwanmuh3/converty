import type { DevTransformResult } from '../types';
import { parseJsonError } from './json';

export function transformUrlParser(
	input: string,
	options: Record<string, string>
): DevTransformResult {
	const mode = options.mode ?? 'parse';
	const trimmed = input.trim();

	if (!trimmed) {
		return {
			ok: false,
			output: '',
			outputExt: mode === 'parse' ? 'json' : 'txt',
			outputMime: mode === 'parse' ? 'application/json' : 'text/plain',
			notices: [],
			error: { message: 'Input is empty. Paste a URL, query string, or JSON object.' }
		};
	}

	if (mode === 'encode') {
		return {
			ok: true,
			output: encodeURIComponent(input),
			outputExt: 'txt',
			outputMime: 'text/plain',
			notices: []
		};
	}

	if (mode === 'decode') {
		try {
			return {
				ok: true,
				output: decodeURIComponent(trimmed.replace(/\+/g, '%20')),
				outputExt: 'txt',
				outputMime: 'text/plain',
				notices: []
			};
		} catch {
			return {
				ok: false,
				output: '',
				outputExt: 'txt',
				outputMime: 'text/plain',
				notices: [],
				error: { message: 'Malformed percent-encoding sequence in input.' }
			};
		}
	}

	if (mode === 'build') {
		let parsed: unknown;
		try {
			parsed = JSON.parse(trimmed);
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
		if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
			return {
				ok: false,
				output: '',
				outputExt: 'txt',
				outputMime: 'text/plain',
				notices: [],
				error: { message: 'Build mode expects a JSON object of query parameters.' }
			};
		}
		const obj = parsed as Record<string, unknown>;
		const params = new URLSearchParams();
		const sourceParams =
			obj.params && typeof obj.params === 'object' && !Array.isArray(obj.params)
				? (obj.params as Record<string, unknown>)
				: obj;
		for (const [k, v] of Object.entries(sourceParams)) {
			if (Array.isArray(v)) {
				for (const item of v) params.append(k, String(item));
			} else if (v !== null && v !== undefined) {
				params.append(k, String(v));
			}
		}
		const qs = params.toString();
		const base =
			typeof obj.origin === 'string'
				? `${obj.origin}${typeof obj.pathname === 'string' ? obj.pathname : '/'}`
				: '';
		const hash = typeof obj.hash === 'string' ? obj.hash : '';
		const output = base ? `${base}${qs ? `?${qs}` : ''}${hash}` : qs;
		return {
			ok: true,
			output,
			outputExt: 'txt',
			outputMime: 'text/plain',
			notices: []
		};
	}

	// Default: parse URL or bare query string into structured JSON
	const notices: string[] = [];
	let url: URL;
	const hasScheme = /^[a-zA-Z][a-zA-Z\d+\-.]*:\/\//.test(trimmed);
	if (hasScheme) {
		try {
			url = new URL(trimmed);
		} catch {
			return {
				ok: false,
				output: '',
				outputExt: 'json',
				outputMime: 'application/json',
				notices: [],
				error: { message: 'Could not parse URL. Check scheme, host and encoding.' }
			};
		}
	} else {
		const qs = trimmed.startsWith('?') ? trimmed : `?${trimmed}`;
		url = new URL(`https://example.invalid/${qs}`);
		notices.push('No URL scheme detected; parsed input as a query string.');
	}

	const params: Record<string, string | string[]> = {};
	for (const [key, value] of url.searchParams.entries()) {
		const existing = params[key];
		if (existing === undefined) {
			params[key] = value;
		} else if (Array.isArray(existing)) {
			existing.push(value);
		} else {
			params[key] = [existing, value];
		}
	}

	const result = hasScheme
		? {
				href: url.href,
				protocol: url.protocol,
				origin: url.origin,
				host: url.host,
				pathname: url.pathname,
				search: url.search,
				hash: url.hash,
				params
			}
		: { params };

	return {
		ok: true,
		output: JSON.stringify(result, null, 2),
		outputExt: 'json',
		outputMime: 'application/json',
		notices
	};
}
