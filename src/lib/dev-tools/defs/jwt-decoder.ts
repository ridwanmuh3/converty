import type { DevToolDef } from '../types';

const jwtDecoder: DevToolDef = {
	slug: 'jwt-decoder',
	name: 'JWT Decoder',
	shortName: 'JWT Decode',
	tagline: 'Inspect JWT header, payload and expiry offline.',
	description:
		'Decode JSON Web Token headers, payloads and timestamp claims (iat, nbf, exp) locally. Safe for sensitive tokens because nothing leaves your tab.',
	inputExtensions: ['txt', 'jwt'],
	acceptAttr: '.txt,.jwt,text/plain',
	outputExt: 'json',
	outputMime: 'application/json',
	outputLabel: 'JSON',
	inputLabel: 'JWT token input',
	bidirectional: false,
	primaryActionLabel: 'Decode JWT',
	fidelity: 'fair',
	fidelityTitle: 'Inspect only (unverified)',
	fidelityNote:
		'Base64URL-decodes the header and payload and formats iat/nbf/exp Unix timestamps as ISO-8601 dates. Strips an optional "Bearer " prefix.',
	limitations: [
		'Signatures are NOT verified offline — never trust decoded claims for authorization.',
		'Encrypted tokens (JWE, 5 segments) are not supported.'
	],
	options: [
		{
			key: 'indent',
			label: 'Indentation',
			type: 'select',
			choices: [
				{ value: '2', label: '2 spaces' },
				{ value: '4', label: '4 spaces' }
			],
			defaultValue: '2'
		}
	],
	sample:
		'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJzdWIiOiIxMjM0NTY3ODkwIiwibmFtZSI6IkFkYSBMb3ZlbGFjZSIsImlhdCI6MTczNTExMjQwMCwiZXhwIjoxOTAwMDAwMDAwfQ.signature_placeholder',
	searchTerms: ['jwt', 'token', 'bearer', 'decode', 'claims', 'auth', 'header', 'payload']
};

export default jwtDecoder;
