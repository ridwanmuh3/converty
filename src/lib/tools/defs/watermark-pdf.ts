import { LIMITS } from '#lib/core/limits';
import { defineTool } from '../define';

export default defineTool({
	slug: 'watermark-pdf',
	name: 'Watermark PDF',
	shortName: 'Watermark',
	icon: 'pdf',
	category: 'document',
	input: {
		extensions: ['pdf'],
		kinds: ['pdf'],
		acceptAttr: '.pdf,application/pdf'
	},
	output: {
		ext: 'pdf',
		mime: 'application/pdf',
		label: 'PDF'
	},
	pipeline: 'annotate-pdf',
	worker: 'pdf-edit',
	memoryWeight: 2,
	arity: 'single',
	// A watermark needs text the visitor must type, so it stays a deliberate destination. It also keeps “Convert to PDF”
	// meaning Merge PDF in the drop chooser.
	excludeFromChooser: true,
	// The pipeline is shared with two other routes; the mode is not a user choice.
	fixedOptions: { mode: 'watermark' },
	copy: {
		tagline: 'Stamp text over the pages of a PDF.',
		description:
			'Write text over every page or a page range, at nine positions, in any size, opacity and angle.',
		fidelity: 'good',
		fidelityTitle: 'Text layer added',
		fidelityNote:
			'The stamp is a new text layer on top of each page. Existing text, images and links are untouched, so the file stays searchable.',
		limitations: [
			'Standard PDF fonts only: Latin letters, digits and common punctuation. Other scripts are refused rather than drawn as blanks.',
			'The stamp is added, never removed — an existing watermark in the source PDF stays where it is.',
			'A long stamp is shrunk to fit the page rather than wrapped onto a second line.',
			`Password-protected PDFs and files over ${LIMITS.maxPdfPages} pages must be unlocked or split first.`
		]
	},
	options: [
		{
			key: 'text',
			label: 'Watermark text',
			type: 'text',
			placeholder: 'CONFIDENTIAL',
			defaultValue: 'CONFIDENTIAL'
		},
		{
			key: 'position',
			label: 'Position',
			type: 'select',
			choices: [
				{ value: 'top-left', label: 'Top left' },
				{ value: 'top-center', label: 'Top centre' },
				{ value: 'top-right', label: 'Top right' },
				{ value: 'middle-left', label: 'Middle left' },
				{ value: 'middle-center', label: 'Centre' },
				{ value: 'middle-right', label: 'Middle right' },
				{ value: 'bottom-left', label: 'Bottom left' },
				{ value: 'bottom-center', label: 'Bottom centre' },
				{ value: 'bottom-right', label: 'Bottom right' }
			],
			defaultValue: 'middle-center'
		},
		{
			key: 'rotation',
			label: 'Angle',
			type: 'select',
			choices: [
				{ value: '0', label: 'Horizontal' },
				{ value: '45', label: 'Diagonal 45°' },
				{ value: '90', label: 'Vertical' }
			],
			defaultValue: '45'
		},
		{
			key: 'opacity',
			label: 'Opacity',
			type: 'range',
			min: 0.05,
			max: 1,
			step: 0.05,
			defaultValue: '0.2',
			display: 'percent',
			hint: 'Lower keeps the page text readable underneath.'
		},
		{
			key: 'fontSize',
			label: 'Size',
			type: 'select',
			choices: [
				{ value: '18', label: 'Small — 18 pt' },
				{ value: '24', label: '24 pt' },
				{ value: '36', label: 'Medium — 36 pt' },
				{ value: '48', label: '48 pt' },
				{ value: '64', label: 'Large — 64 pt' },
				{ value: '96', label: '96 pt' }
			],
			defaultValue: '36'
		},
		{
			key: 'range',
			label: 'Pages',
			type: 'text',
			placeholder: 'All pages',
			defaultValue: 'All pages',
			hint: 'Leave as “All pages”, or enter ranges like 1-3, 5.'
		}
	]
});
