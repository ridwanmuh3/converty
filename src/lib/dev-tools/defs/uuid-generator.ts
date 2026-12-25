import type { DevToolDef } from '../types';

const uuidGenerator: DevToolDef = {
	slug: 'uuid-generator',
	name: 'UUID & ULID Generator',
	shortName: 'UUID / ULID',
	tagline: 'Generate UUID v4, v7 and ULID identifiers offline.',
	description:
		'Create cryptographically random UUID v4, timestamp-ordered UUID v7, or Crockford Base32 ULIDs in bulk using crypto.getRandomValues.',
	inputExtensions: ['txt'],
	acceptAttr: '.txt,text/plain',
	outputExt: 'txt',
	outputMime: 'text/plain',
	outputLabel: 'Identifiers',
	inputLabel: 'Quantity (1–500)',
	bidirectional: false,
	primaryActionLabel: 'Generate',
	fidelity: 'good',
	fidelityTitle: 'CSPRNG (RFC 9562)',
	fidelityNote:
		'All identifiers are generated locally with crypto.getRandomValues() — nothing is sent to a server.',
	limitations: [
		'Bulk generation is capped at 500 identifiers per run.',
		'UUID v7 and ULID embed the current Unix millisecond timestamp.'
	],
	options: [
		{
			key: 'type',
			label: 'Format',
			type: 'select',
			choices: [
				{ value: 'v4', label: 'UUID v4 (random)' },
				{ value: 'v7', label: 'UUID v7 (time-ordered)' },
				{ value: 'ulid', label: 'ULID (26-char Base32)' }
			],
			defaultValue: 'v4'
		},
		{
			key: 'count',
			label: 'Default count',
			type: 'select',
			choices: [
				{ value: '1', label: '1' },
				{ value: '5', label: '5' },
				{ value: '10', label: '10' },
				{ value: '25', label: '25' },
				{ value: '50', label: '50' }
			],
			defaultValue: '10'
		},
		{
			key: 'case',
			label: 'Case',
			type: 'select',
			choices: [
				{ value: 'lower', label: 'lowercase' },
				{ value: 'upper', label: 'UPPERCASE' }
			],
			defaultValue: 'lower'
		}
	],
	sample: '10',
	searchTerms: ['uuid', 'guid', 'ulid', 'v4', 'v7', 'id', 'identifier', 'random', 'generator']
};

export default uuidGenerator;
