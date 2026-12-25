import type { DevToolDef } from '../types';

const hashGenerator: DevToolDef = {
	slug: 'hash-generator',
	name: 'Hash & HMAC Generator',
	shortName: 'Hash / HMAC',
	tagline: 'Compute SHA-256, SHA-512 and HMAC locally.',
	description:
		'Generate cryptographic digests (SHA-256, SHA-384, SHA-512, SHA-1) or HMAC signatures using the native Web Crypto API — zero dependencies and no uploads.',
	inputExtensions: ['txt'],
	acceptAttr: '.txt,text/plain',
	outputExt: 'txt',
	outputMime: 'text/plain',
	outputLabel: 'Digest',
	inputLabel: 'Text to hash (HMAC: line 1 = secret, line 2+ = message)',
	bidirectional: false,
	primaryActionLabel: 'Compute hash',
	fidelity: 'good',
	fidelityTitle: 'Web Crypto API',
	fidelityNote:
		'Uses crypto.subtle directly in your browser. Inputs and HMAC secrets never leave this tab.',
	limitations: [
		'MD5 is intentionally omitted because Web Crypto does not implement it and it is cryptographically broken.',
		'In HMAC mode, the first line is used as the UTF-8 secret key and the remaining lines are the message.'
	],
	options: [
		{
			key: 'algorithm',
			label: 'Algorithm',
			type: 'select',
			choices: [
				{ value: 'SHA-256', label: 'SHA-256' },
				{ value: 'SHA-512', label: 'SHA-512' },
				{ value: 'SHA-384', label: 'SHA-384' },
				{ value: 'SHA-1', label: 'SHA-1 (legacy)' }
			],
			defaultValue: 'SHA-256'
		},
		{
			key: 'mode',
			label: 'Mode',
			type: 'select',
			choices: [
				{ value: 'digest', label: 'Plain hash digest' },
				{ value: 'hmac', label: 'HMAC (line 1 = key)' }
			],
			defaultValue: 'digest'
		},
		{
			key: 'encoding',
			label: 'Output format',
			type: 'select',
			choices: [
				{ value: 'hex', label: 'Hex (lowercase)' },
				{ value: 'HEX', label: 'Hex (UPPERCASE)' },
				{ value: 'base64', label: 'Base64' }
			],
			defaultValue: 'hex'
		}
	],
	sample: 'converty-local-hash',
	searchTerms: [
		'hash',
		'sha256',
		'sha512',
		'sha384',
		'sha1',
		'hmac',
		'digest',
		'checksum',
		'crypto'
	]
};

export default hashGenerator;
