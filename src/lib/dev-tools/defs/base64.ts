import type { DevToolDef } from '../types';

const base64Tool: DevToolDef = {
	slug: 'base64',
	name: 'Base64 Encoder / Decoder',
	shortName: 'Base64',
	tagline: 'Encode or decode UTF-8 text and Base64 locally.',
	description:
		'Convert UTF-8 text to standard or URL-safe Base64 (with optional data URL prefix) or decode Base64 strings back to text in your browser.',
	inputExtensions: ['txt', 'b64'],
	acceptAttr: '.txt,.b64,text/plain',
	outputExt: 'txt',
	outputMime: 'text/plain',
	outputLabel: 'Text / Base64',
	inputLabel: 'Text or Base64 input',
	bidirectional: true,
	directionKey: 'direction',
	primaryActionLabel: 'Convert',
	fidelity: 'good',
	fidelityTitle: 'UTF-8 safe',
	fidelityNote:
		'Encodes via TextEncoder before Base64 so emoji and non-ASCII text round-trip reliably.',
	limitations: [
		'Decoding non-UTF-8 binary data replaces invalid byte sequences with U+FFFD.',
		'Inputs over 10 MB are refused to keep the tab inside its memory budget.'
	],
	options: [
		{
			key: 'direction',
			label: 'Direction',
			type: 'select',
			choices: [
				{ value: 'encode', label: 'Encode (Text → Base64)' },
				{ value: 'decode', label: 'Decode (Base64 → Text)' }
			],
			defaultValue: 'encode'
		},
		{
			key: 'urlSafe',
			label: 'URL-safe alphabet',
			type: 'select',
			choices: [
				{ value: 'off', label: 'Standard (+ / =)' },
				{ value: 'on', label: 'URL-safe (- _, no padding)' }
			],
			defaultValue: 'off'
		},
		{
			key: 'dataUrl',
			label: 'Data URL prefix',
			type: 'select',
			choices: [
				{ value: 'off', label: 'Off' },
				{ value: 'on', label: 'Prepend data:text/plain;base64,' }
			],
			defaultValue: 'off'
		}
	],
	sample: 'Converty keeps secrets local — zero uploads! 🔐',
	searchTerms: ['base64', 'b64', 'encode', 'decode', 'utf8', 'data url', 'base64url']
};

export default base64Tool;
