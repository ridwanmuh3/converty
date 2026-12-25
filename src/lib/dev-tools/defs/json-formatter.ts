import type { DevToolDef } from '../types';

const jsonFormatter: DevToolDef = {
	slug: 'json-formatter',
	name: 'JSON Formatter',
	shortName: 'JSON Format',
	tagline: 'Format, minify and validate JSON locally.',
	description:
		'Prettify, minify, sort keys, escape strings and validate JSON payloads in your browser with exact line and column error reporting.',
	inputExtensions: ['json'],
	acceptAttr: '.json,application/json,text/plain',
	outputExt: 'json',
	outputMime: 'application/json',
	outputLabel: 'JSON',
	inputLabel: 'JSON input',
	bidirectional: false,
	primaryActionLabel: 'Format JSON',
	supportsMinify: true,
	fidelity: 'good',
	fidelityTitle: 'Strict RFC 8259',
	fidelityNote:
		'Uses the browser’s native JSON parser and serialiser. Valid JSON round-trips with exact structure.',
	limitations: [
		'Strict RFC 8259 JSON only — comments and trailing commas are rejected.',
		'Integers beyond ±(2^53 − 1) lose precision under JavaScript’s JSON.parse.',
		'Payloads over 10 MB are refused to keep the tab inside its memory budget.'
	],
	options: [
		{
			key: 'indent',
			label: 'Indentation',
			type: 'select',
			choices: [
				{ value: '2', label: '2 spaces' },
				{ value: '4', label: '4 spaces' },
				{ value: 'tab', label: 'Tab' }
			],
			defaultValue: '2'
		},
		{
			key: 'sortKeys',
			label: 'Sort object keys',
			type: 'select',
			choices: [
				{ value: 'off', label: 'Keep original order' },
				{ value: 'asc', label: 'Alphabetical (A–Z)' }
			],
			defaultValue: 'off'
		},
		{
			key: 'escapeMode',
			label: 'String escaping',
			type: 'select',
			choices: [
				{ value: 'none', label: 'None (normal JSON)' },
				{ value: 'escape', label: 'Escape as JSON string' },
				{ value: 'unescape', label: 'Unescape JSON string' }
			],
			defaultValue: 'none'
		}
	],
	sample: JSON.stringify(
		{
			service: 'converty',
			version: 5,
			privacy: { uploads: false, offlineReady: true },
			formats: ['json', 'yaml', 'csv', 'toml'],
			limits: { maxFileMB: 50, maxTextMB: 10 }
		},
		null,
		2
	),
	searchTerms: ['json', 'format', 'formatter', 'prettify', 'beautify', 'minify', 'validate', 'lint']
};

export default jsonFormatter;
