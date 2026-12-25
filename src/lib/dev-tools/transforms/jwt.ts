import type { DevTransformResult } from '../types';

function decodeBase64UrlJson(segment: string): unknown {
	const normalized = segment.replace(/-/g, '+').replace(/_/g, '/');
	const padLen = (4 - (normalized.length % 4)) % 4;
	const binary = atob(normalized + '='.repeat(padLen));
	const bytes = new Uint8Array(binary.length);
	for (let i = 0; i < binary.length; i += 1) {
		bytes[i] = binary.charCodeAt(i);
	}
	const text = new TextDecoder('utf-8', { fatal: false }).decode(bytes);
	return JSON.parse(text);
}

function formatUnixTime(value: unknown): string | undefined {
	if (typeof value !== 'number' || !Number.isFinite(value)) return undefined;
	return new Date(value * 1000).toISOString();
}

export function transformJwtDecoder(
	input: string,
	options: Record<string, string>
): DevTransformResult {
	const token = input.trim().replace(/^Bearer\s+/i, '');
	if (!token) {
		return {
			ok: false,
			output: '',
			outputExt: 'json',
			outputMime: 'application/json',
			notices: [],
			error: { message: 'Input is empty. Paste a JWT (three dot-separated Base64URL parts).' }
		};
	}

	const parts = token.split('.');
	if (parts.length !== 3) {
		return {
			ok: false,
			output: '',
			outputExt: 'json',
			outputMime: 'application/json',
			notices: [],
			error: {
				message: `Expected 3 dot-separated JWT segments, found ${parts.length}.`
			}
		};
	}

	let header: unknown;
	let payload: unknown;
	try {
		header = decodeBase64UrlJson(parts[0]);
	} catch {
		return {
			ok: false,
			output: '',
			outputExt: 'json',
			outputMime: 'application/json',
			notices: [],
			error: { message: 'Could not decode JWT header segment as Base64URL JSON.' }
		};
	}

	try {
		payload = decodeBase64UrlJson(parts[1]);
	} catch {
		return {
			ok: false,
			output: '',
			outputExt: 'json',
			outputMime: 'application/json',
			notices: [],
			error: { message: 'Could not decode JWT payload segment as Base64URL JSON.' }
		};
	}

	const notices = ['Signature is NOT verified offline. Do not trust unverified claims.'];
	const claims =
		payload && typeof payload === 'object' && !Array.isArray(payload)
			? (payload as Record<string, unknown>)
			: null;

	const timestamps: Record<string, string> = {};
	if (claims) {
		for (const key of ['iat', 'nbf', 'exp']) {
			const iso = formatUnixTime(claims[key]);
			if (iso) timestamps[key] = iso;
		}
		if (typeof claims.exp === 'number' && Number.isFinite(claims.exp)) {
			const expired = claims.exp * 1000 < Date.now();
			notices.push(
				expired
					? `Token expired at ${new Date(claims.exp * 1000).toISOString()}.`
					: `Token expires at ${new Date(claims.exp * 1000).toISOString()}.`
			);
		}
	}

	const indent = Number(options.indent ?? 2) || 2;
	const decoded = {
		header,
		payload,
		...(Object.keys(timestamps).length > 0 ? { timestamps } : {}),
		signature: parts[2] || '(empty)'
	};

	return {
		ok: true,
		output: JSON.stringify(decoded, null, indent),
		outputExt: 'json',
		outputMime: 'application/json',
		notices
	};
}
