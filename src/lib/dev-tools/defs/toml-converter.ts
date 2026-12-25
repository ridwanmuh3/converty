import type { DevToolDef } from '../types';

const tomlConverter: DevToolDef = {
	slug: 'toml-converter',
	name: 'TOML ↔ JSON / YAML',
	shortName: 'TOML Convert',
	tagline: 'Convert TOML configs to and from JSON or YAML.',
	description:
		'Parse TOML 1.0 files like Cargo.toml and pyproject.toml into JSON or YAML, or generate TOML from JSON and YAML locally.',
	inputExtensions: ['toml', 'json', 'yaml', 'yml'],
	acceptAttr: '.toml,.json,.yaml,.yml,application/toml,application/json,text/yaml,text/plain',
	outputExt: 'json',
	outputMime: 'application/json',
	outputLabel: 'TOML / JSON / YAML',
	inputLabel: 'TOML, JSON or YAML input',
	bidirectional: true,
	primaryActionLabel: 'Convert',
	fidelity: 'fair',
	fidelityTitle: 'TOML 1.0 compliant',
	fidelityNote:
		'Uses the TOML 1.0 spec via smol-toml. Values that TOML cannot express (such as null) are omitted and listed as notices.',
	limitations: [
		'TOML has no null value — keys with null values are omitted when converting to TOML (reported via notice).',
		'TOML documents must have a table (object) at the root, not a bare array or primitive.',
		'Comments are not preserved across format conversions.'
	],
	options: [
		{
			key: 'from',
			label: 'From',
			type: 'select',
			choices: [
				{ value: 'toml', label: 'TOML' },
				{ value: 'json', label: 'JSON' },
				{ value: 'yaml', label: 'YAML' }
			],
			defaultValue: 'toml'
		},
		{
			key: 'to',
			label: 'To',
			type: 'select',
			choices: [
				{ value: 'json', label: 'JSON' },
				{ value: 'yaml', label: 'YAML' },
				{ value: 'toml', label: 'TOML' }
			],
			defaultValue: 'json'
		},
		{
			key: 'indent',
			label: 'Indentation (JSON / YAML)',
			type: 'select',
			choices: [
				{ value: '2', label: '2 spaces' },
				{ value: '4', label: '4 spaces' }
			],
			defaultValue: '2'
		},
		{
			key: 'sortKeys',
			label: 'Sort keys',
			type: 'select',
			choices: [
				{ value: 'off', label: 'Keep original order' },
				{ value: 'asc', label: 'Alphabetical (A–Z)' }
			],
			defaultValue: 'off'
		}
	],
	sample: `[project]
name = "converty"
version = "0.1.0"

[privacy]
uploads = false
offline_ready = true

[formats]
enabled = ["json", "yaml", "csv", "toml"]
`,
	searchTerms: ['toml', 'json', 'yaml', 'cargo', 'pyproject', 'config', 'convert']
};

export default tomlConverter;
