import type { DevToolDef } from '../types';

const jsonToTs: DevToolDef = {
	slug: 'json-to-ts',
	name: 'JSON → TypeScript & Schema',
	shortName: 'JSON → TS',
	tagline: 'Generate TypeScript interfaces or JSON Schema.',
	description:
		'Infer TypeScript interfaces or JSON Schema (draft 2020-12) directly from sample JSON payloads in your browser with zero dependencies.',
	inputExtensions: ['json'],
	acceptAttr: '.json,application/json,text/plain',
	outputExt: 'ts',
	outputMime: 'text/plain',
	outputLabel: 'TypeScript / Schema',
	inputLabel: 'JSON sample input',
	bidirectional: false,
	primaryActionLabel: 'Generate',
	fidelity: 'fair',
	fidelityTitle: 'Inferred from sample',
	fidelityNote:
		'Types are inferred structurally from one JSON payload. Arrays of objects merge discovered keys.',
	limitations: [
		'Cannot distinguish optional vs required properties that are absent from the sample payload.',
		'Empty arrays infer unknown[] or {}.'
	],
	options: [
		{
			key: 'format',
			label: 'Output format',
			type: 'select',
			choices: [
				{ value: 'ts', label: 'TypeScript interfaces' },
				{ value: 'schema', label: 'JSON Schema (2020-12)' }
			],
			defaultValue: 'ts'
		},
		{
			key: 'exportAll',
			label: 'Export keyword (TS)',
			type: 'select',
			choices: [
				{ value: 'on', label: 'Export all interfaces' },
				{ value: 'off', label: 'No export keyword' }
			],
			defaultValue: 'on'
		},
		{
			key: 'optionalNulls',
			label: 'Null fields (TS)',
			type: 'select',
			choices: [
				{ value: 'on', label: 'Mark null fields optional (?)' },
				{ value: 'off', label: 'Keep required' }
			],
			defaultValue: 'on'
		}
	],
	sample: JSON.stringify(
		{
			id: 42,
			name: 'Converty',
			active: true,
			owner: { login: 'dev', email: null },
			tags: ['local', 'offline']
		},
		null,
		2
	),
	searchTerms: ['json', 'typescript', 'ts', 'interface', 'type', 'schema', 'json-schema', 'typegen']
};

export default jsonToTs;
