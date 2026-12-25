import type { DevToolDef } from '../types';

const urlParser: DevToolDef = {
	slug: 'url-parser',
	name: 'URL & Query String Parser',
	shortName: 'URL Parser',
	tagline: 'Parse, build, encode and decode URLs locally.',
	description:
		'Break URLs or query strings into structured JSON, build query strings from JSON, or percent-encode/decode components in your browser.',
	inputExtensions: ['txt', 'json'],
	acceptAttr: '.txt,.json,text/plain,application/json',
	outputExt: 'json',
	outputMime: 'application/json',
	outputLabel: 'JSON / URL',
	inputLabel: 'URL, query string, or JSON input',
	bidirectional: false,
	primaryActionLabel: 'Run',
	fidelity: 'good',
	fidelityTitle: 'WHATWG URL API',
	fidelityNote:
		'Uses the browser’s native URL and URLSearchParams parsers. Repeated query keys are preserved as JSON arrays.',
	limitations: [
		'Inputs without a scheme are parsed as bare query strings.',
		'Build mode expects a JSON object of key/value pairs.'
	],
	options: [
		{
			key: 'mode',
			label: 'Mode',
			type: 'select',
			choices: [
				{ value: 'parse', label: 'Parse URL / Query → JSON' },
				{ value: 'build', label: 'Build Query / URL from JSON' },
				{ value: 'encode', label: 'Encode URI component' },
				{ value: 'decode', label: 'Decode URI component' }
			],
			defaultValue: 'parse'
		}
	],
	sample: 'https://example.com/search?q=json+yaml&tag=dev&tag=offline&page=2#results',
	searchTerms: ['url', 'query', 'querystring', 'params', 'encode', 'decode', 'uri', 'percent']
};

export default urlParser;
