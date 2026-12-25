import type { DevToolDef } from '../types';

const jsonYaml: DevToolDef = {
	slug: 'json-yaml',
	name: 'JSON ↔ YAML',
	shortName: 'JSON ↔ YAML',
	tagline: 'Convert between JSON and YAML both ways.',
	description:
		'Convert JSON payloads to YAML 1.2 or YAML configs to JSON in your browser. Supports multi-document YAML and reports dropped comments.',
	inputExtensions: ['json', 'yaml', 'yml'],
	acceptAttr: '.json,.yaml,.yml,application/json,text/yaml,text/plain',
	outputExt: 'yaml',
	outputMime: 'text/yaml',
	outputLabel: 'YAML / JSON',
	inputLabel: 'JSON or YAML input',
	bidirectional: true,
	directionKey: 'direction',
	primaryActionLabel: 'Convert',
	fidelity: 'good',
	fidelityTitle: 'Structure preserved',
	fidelityNote:
		'Objects, arrays, numbers, booleans and nulls convert directly between JSON and YAML 1.2. Comments and anchors are surfaced as notices when lost.',
	limitations: [
		'YAML comments, anchors, aliases and custom tags do not exist in JSON and are dropped on YAML → JSON.',
		'Multi-document YAML converts to a JSON array when enabled; otherwise only the first document is converted.',
		'Integers beyond ±(2^53 − 1) may lose precision when serialised through JSON.'
	],
	options: [
		{
			key: 'direction',
			label: 'Direction',
			type: 'select',
			choices: [
				{ value: 'json-to-yaml', label: 'JSON → YAML' },
				{ value: 'yaml-to-json', label: 'YAML → JSON' }
			],
			defaultValue: 'json-to-yaml'
		},
		{
			key: 'indent',
			label: 'Indentation',
			type: 'select',
			choices: [
				{ value: '2', label: '2 spaces' },
				{ value: '4', label: '4 spaces' }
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
			key: 'multiDoc',
			label: 'Multi-document YAML',
			type: 'select',
			choices: [
				{ value: 'on', label: 'Convert all as JSON array' },
				{ value: 'off', label: 'First document only' }
			],
			defaultValue: 'on'
		}
	],
	sample: JSON.stringify(
		{
			name: 'converty-api',
			env: 'production',
			ports: [80, 443],
			features: { offline: true, telemetry: false }
		},
		null,
		2
	),
	searchTerms: ['json', 'yaml', 'yml', 'convert', 'json to yaml', 'yaml to json', 'config']
};

export default jsonYaml;
