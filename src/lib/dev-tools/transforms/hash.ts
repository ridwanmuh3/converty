import type { DevTransformResult } from '../types';

function bytesToHex(bytes: Uint8Array, upper: boolean): string {
	const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
	return upper ? hex.toUpperCase() : hex;
}

function bytesToBase64(bytes: Uint8Array): string {
	let binary = '';
	for (let i = 0; i < bytes.length; i += 1) {
		binary += String.fromCharCode(bytes[i]);
	}
	return btoa(binary);
}

const VALID_ALGOS = ['SHA-256', 'SHA-512', 'SHA-384', 'SHA-1'] as const;

export async function transformHashGenerator(
	input: string,
	options: Record<string, string>
): Promise<DevTransformResult> {
	const algorithm = (
		VALID_ALGOS.includes(options.algorithm as (typeof VALID_ALGOS)[number])
			? options.algorithm
			: 'SHA-256'
	) as (typeof VALID_ALGOS)[number];
	const encoding = options.encoding ?? 'hex';
	const mode = options.mode ?? 'digest';

	if (!input) {
		return {
			ok: false,
			output: '',
			outputExt: 'txt',
			outputMime: 'text/plain',
			notices: [],
			error: { message: 'Input is empty. Enter text to hash.' }
		};
	}

	if (typeof crypto === 'undefined' || !crypto.subtle) {
		return {
			ok: false,
			output: '',
			outputExt: 'txt',
			outputMime: 'text/plain',
			notices: [],
			error: { message: 'Web Crypto API (crypto.subtle) is unavailable in this context.' }
		};
	}

	const enc = new TextEncoder();
	const notices: string[] = [];
	if (algorithm === 'SHA-1') {
		notices.push('SHA-1 is weak for security use; prefer SHA-256 or SHA-512.');
	}

	let digest: ArrayBuffer;
	if (mode === 'hmac') {
		const lines = input.split(/\r?\n/);
		if (lines.length < 2) {
			return {
				ok: false,
				output: '',
				outputExt: 'txt',
				outputMime: 'text/plain',
				notices,
				error: {
					message: 'HMAC mode expects the secret key on line 1 and the message on line 2+.'
				}
			};
		}
		const secret = lines[0];
		const message = lines.slice(1).join('\n');
		const key = await crypto.subtle.importKey(
			'raw',
			enc.encode(secret),
			{ name: 'HMAC', hash: algorithm },
			false,
			['sign']
		);
		digest = await crypto.subtle.sign('HMAC', key, enc.encode(message));
	} else {
		digest = await crypto.subtle.digest(algorithm, enc.encode(input));
	}

	const bytes = new Uint8Array(digest);
	const output =
		encoding === 'base64' ? bytesToBase64(bytes) : bytesToHex(bytes, encoding === 'HEX');

	return {
		ok: true,
		output,
		outputExt: 'txt',
		outputMime: 'text/plain',
		notices
	};
}
