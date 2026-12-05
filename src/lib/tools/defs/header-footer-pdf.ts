import { LIMITS } from '#lib/core/limits';
import { defineTool } from '../define';

export default defineTool({
	slug: 'header-footer-pdf',
	name: 'Header and Footer',
	shortName: 'Header & footer',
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
	// Header text must be typed, so it stays a deliberate destination. It also keeps “Convert to PDF”
	// meaning Merge PDF in the drop chooser.
	excludeFromChooser: true,
	// The pipeline is shared with two other routes; the mode is not a user choice.
	fixedOptions: { mode: 'header-footer' },
	copy: {
		tagline: 'Add a running header or footer to a PDF.',
		description:
			'Write text in the left, centre and right margin slots of every page or a range: a title, a draft label, a note.',
		fidelity: 'good',
		fidelityTitle: 'Text layer added',
		fidelityNote:
			'The lines are drawn as a new text layer in the page margin. Existing content is not moved or re-rendered.',
		limitations: [
			'Standard PDF fonts only: Latin letters, digits and common punctuation. Other scripts are refused rather than drawn as blanks.',
			'Text is added, never removed — a header already in the source PDF stays where it is.',
			'Each slot is a single line that shrinks to fit, so long text gets smaller instead of wrapping.',
			`Password-protected PDFs and files over ${LIMITS.maxPdfPages} pages must be unlocked or split first.`
		]
	},
	options: [
		{
			key: 'left',
			label: 'Left',
			type: 'text',
			placeholder: 'Internal draft',
			defaultValue: ''
		},
		{
			key: 'center',
			label: 'Centre',
			type: 'text',
			placeholder: 'Document title',
			defaultValue: ''
		},
		{
			key: 'right',
			label: 'Right',
			type: 'text',
			placeholder: 'Confidential',
			defaultValue: ''
		},
		{
			key: 'placement',
			label: 'Edge',
			type: 'select',
			choices: [
				{ value: 'header', label: 'Header — top of the page' },
				{ value: 'footer', label: 'Footer — bottom of the page' },
				{ value: 'both', label: 'Both edges' }
			],
			defaultValue: 'header'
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
