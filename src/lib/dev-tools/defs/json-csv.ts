import type { DevToolDef } from '../types';

const jsonCsv: DevToolDef = {
	slug: 'json-csv',
	name: 'JSON ↔ CSV',
	shortName: 'JSON ↔ CSV',
	tagline: 'Convert between JSON arrays and RFC 4180 CSV.',
	description:
		'Turn JSON arrays of objects into CSV spreadsheets or parse CSV files into typed JSON arrays — with optional dot-flattening and UTF-8 BOM.',
	inputExtensions: ['json', 'csv'],
	acceptAttr: '.json,.csv,application/json,text/csv,text/plain',
	outputExt: 'csv',
	outputMime: 'text/csv',
	outputLabel: 'CSV / JSON',
	inputLabel: 'JSON or CSV input',
	bidirectional: true,
	directionKey: 'direction',
	primaryActionLabel: 'Convert',
	fidelity: 'fair',
	fidelityTitle: 'Flat table model',
	fidelityNote:
		'RFC 4180 quoting handles commas, quotes and newlines inside cells. Nested objects can be flattened with dot notation; nested arrays are JSON-stringified.',
	limitations: [
		'JSON → CSV expects an array of objects; a single object is wrapped as a one-row table with a notice.',
		'Nested arrays are serialised as JSON strings inside the cell.',
		'CSV carries no native data types; enable type inference to restore numbers, booleans and nulls.'
	],
	options: [
		{
			key: 'direction',
			label: 'Direction',
			type: 'select',
			choices: [
				{ value: 'json-to-csv', label: 'JSON → CSV' },
				{ value: 'csv-to-json', label: 'CSV → JSON' }
			],
			defaultValue: 'json-to-csv'
		},
		{
			key: 'delimiter',
			label: 'Delimiter',
			type: 'select',
			choices: [
				{ value: ',', label: 'Comma (,)' },
				{ value: ';', label: 'Semicolon (;)' },
				{ value: 'tab', label: 'Tab (\\t)' }
			],
			defaultValue: ','
		},
		{
			key: 'header',
			label: 'Header row',
			type: 'select',
			choices: [
				{ value: 'on', label: 'Include / use header row' },
				{ value: 'off', label: 'No header row' }
			],
			defaultValue: 'on'
		},
		{
			key: 'flatten',
			label: 'Nested objects (JSON → CSV)',
			type: 'select',
			choices: [
				{ value: 'dot', label: 'Flatten with dot notation' },
				{ value: 'off', label: 'Keep as JSON string' }
			],
			defaultValue: 'dot'
		},
		{
			key: 'inferTypes',
			label: 'Infer types (CSV → JSON)',
			type: 'select',
			choices: [
				{ value: 'on', label: 'Numbers, booleans and null' },
				{ value: 'off', label: 'Keep everything as strings' }
			],
			defaultValue: 'on'
		},
		{
			key: 'bom',
			label: 'UTF-8 BOM (for Excel)',
			type: 'select',
			choices: [
				{ value: 'off', label: 'Off' },
				{ value: 'on', label: 'Include UTF-8 BOM' }
			],
			defaultValue: 'off'
		}
	],
	sample: JSON.stringify(
		[
			{ id: 1, name: 'Ada', active: true, meta: { role: 'admin', team: 'core' } },
			{ id: 2, name: 'Linus, Jr.', active: false, meta: { role: 'maintainer', team: 'kernel' } }
		],
		null,
		2
	),
	searchTerms: [
		'json',
		'csv',
		'tsv',
		'table',
		'spreadsheet',
		'convert',
		'json to csv',
		'csv to json'
	]
};

export default jsonCsv;
