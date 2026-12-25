import type { DevToolDef } from '../types';

const yamlFormatter: DevToolDef = {
	slug: 'yaml-formatter',
	name: 'YAML Formatter',
	shortName: 'YAML Format',
	tagline: 'Format and validate YAML 1.2 configs locally.',
	description:
		'Normalise indentation, line width and quoting in YAML 1.2 files in your browser with line and column syntax errors.',
	inputExtensions: ['yaml', 'yml'],
	acceptAttr: '.yaml,.yml,text/yaml,text/plain',
	outputExt: 'yaml',
	outputMime: 'text/yaml',
	outputLabel: 'YAML',
	inputLabel: 'YAML input',
	bidirectional: false,
	primaryActionLabel: 'Format YAML',
	fidelity: 'good',
	fidelityTitle: 'YAML 1.2 schema',
	fidelityNote:
		'Formatted with the YAML 1.2 core schema, so values like "yes" and "no" stay strings instead of turning into booleans.',
	limitations: [
		'Uses YAML 1.2 core schema (yes/no/on/off are treated as strings, not booleans).',
		'Formatting may normalise comments, anchors and folded block styles.',
		'Payloads over 10 MB are refused to keep the tab inside its memory budget.'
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
		},
		{
			key: 'lineWidth',
			label: 'Line width',
			type: 'select',
			choices: [
				{ value: '80', label: '80 columns' },
				{ value: '120', label: '120 columns' },
				{ value: '0', label: 'No wrap' }
			],
			defaultValue: '80'
		},
		{
			key: 'quotes',
			label: 'Quote style',
			type: 'select',
			choices: [
				{ value: 'auto', label: 'Auto (minimal quotes)' },
				{ value: 'single', label: 'Single quotes' },
				{ value: 'double', label: 'Double quotes' }
			],
			defaultValue: 'auto'
		},
		{
			key: 'sortKeys',
			label: 'Sort mapping keys',
			type: 'select',
			choices: [
				{ value: 'off', label: 'Keep original order' },
				{ value: 'asc', label: 'Alphabetical (A–Z)' }
			],
			defaultValue: 'off'
		}
	],
	sample: `service: converty
version: 5
privacy:
  uploads: false
  offlineReady: true
formats:
  - json
  - yaml
  - csv
  - toml
limits:
  maxFileMB: 50
  maxTextMB: 10
`,
	searchTerms: ['yaml', 'yml', 'format', 'formatter', 'prettify', 'validate', 'lint', 'config']
};

export default yamlFormatter;
