import type { DevTransformResult } from '../types';

function bytesToBase64(bytes: Uint8Array, urlSafe: boolean): string {
	let binary = '';
	const chunk = 0x8000;
	for (let i = 0; i < bytes.length; i += chunk) {
		binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
	}
	const encoded = btoa(binary);
	return urlSafe ? encoded.replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '') : encoded;
}

function base64ToBytes(input: string): Uint8Array {
	const cleaned = input.replace(/\s+/g, '').replace(/-/g, '+').replace(/_/g, '/');
	const padLen = (4 - (cleaned.length % 4)) % 4;
	const padded = cleaned + '='.repeat(padLen);
	const binary = atob(padded);
	const bytes = new Uint8Array(binary.length);
	for (let i = 0; i < binary.length; i += 1) {
		bytes[i] = binary.charCodeAt(i);
	}
	return bytes;
}

export function transformBase64(
	input: string,
	options: Record<string, string>
): DevTransformResult {
	const direction = options.direction === 'decode' ? 'decode' : 'encode';
	const urlSafe = options.urlSafe === 'on';
	const mime = options.mime || 'text/plain';

	if (!input) {
		return {
			ok: false,
			output: '',
			outputExt: 'txt',
			outputMime: 'text/plain',
			notices: [],
			error: {
				message:
					direction === 'decode'
						? 'Input is empty. Paste Base64 text to decode.'
						: 'Input is empty. Paste UTF-8 text to encode.'
			}
		};
	}

	if (direction === 'encode') {
		const bytes = new TextEncoder().encode(input);
		const encoded = bytesToBase64(bytes, urlSafe);
		const output = options.dataUrl === 'on' ? `data:${mime};base64,${encoded}` : encoded;
		return {
			ok: true,
			output,
			outputExt: 'txt',
			outputMime: 'text/plain',
			notices: urlSafe ? ['Encoded using URL-safe Base64 alphabet (- and _, no padding).'] : []
		};
	}

	// Decode
	const stripped = input.trim().replace(/^data:[^;]+;base64,/i, '');
	try {
		const bytes = base64ToBytes(stripped);
		const decoded = new TextDecoder('utf-8', { fatal: false }).decode(bytes);
		const notices: string[] = [];
		if (decoded.includes('\uFFFD')) {
			notices.push('Decoded bytes contain non-UTF-8 sequences shown as replacement characters.');
		}
		return {
			ok: true,
			output: decoded,
			outputExt: 'txt',
			outputMime: 'text/plain',
			notices
		};
	} catch {
		return {
			ok: false,
			output: '',
			outputExt: 'txt',
			outputMime: 'text/plain',
			notices: [],
			error: { message: 'Invalid Base64 input. Check for illegal characters or bad padding.' }
		};
	}
}
