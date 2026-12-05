import { LIMITS } from '#lib/core/limits';
import { defineTool } from '../define';

export default defineTool({
	slug: 'page-numbers-pdf',
	name: 'Page Numbers',
	shortName: 'Page numbers',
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
	// Numbering needs a style choice, so it stays a deliberate destination. It also keeps “Convert to PDF”
	// meaning Merge PDF in the drop chooser.
	excludeFromChooser: true,
	// The pipeline is shared with two other routes; the mode is not a user choice.
	fixedOptions: { mode: 'page-numbers' },
	copy: {
		tagline: 'Number the pages of a PDF, at the edge you choose.',
		description:
			'Add numbers to every page or all but the first, at one of six edges, in three styles, from any number.',
		fidelity: 'good',
		fidelityTitle: 'Numbers added',
		fidelityNote:
			'Each number is drawn as a new text layer in the page margin. The rendered page and its existing text are unchanged.',
		limitations: [
			'Standard PDF fonts only: the numbers and the words in “Page 1 of N” are Latin, so the style choice is fixed.',
			'Numbers are added, never replaced — a page number already printed on the page stays visible.',
			'Page 1 is the first page of this PDF, not a printed page label from the original document.',
			`Password-protected PDFs and files over ${LIMITS.maxPdfPages} pages must be unlocked or split first.`
		]
	},
	options: [
		{
			key: 'position',
			label: 'Position',
			type: 'select',
			choices: [
				{ value: 'top-left', label: 'Top left' },
				{ value: 'top-center', label: 'Top centre' },
				{ value: 'top-right', label: 'Top right' },
				{ value: 'bottom-left', label: 'Bottom left' },
				{ value: 'bottom-center', label: 'Bottom centre' },
				{ value: 'bottom-right', label: 'Bottom right' }
			],
			defaultValue: 'bottom-center'
		},
		{
			key: 'format',
			label: 'Style',
			type: 'select',
			choices: [
				{ value: 'plain', label: '1' },
				{ value: 'slash', label: '1 / N' },
				{ value: 'page', label: 'Page 1 of N' }
			],
			defaultValue: 'plain'
		},
		{
			key: 'startAt',
			label: 'Start at',
			type: 'select',
			choices: [
				{ value: '1', label: '1' },
				{ value: '0', label: '0' },
				{ value: '2', label: '2' },
				{ value: '3', label: '3' },
				{ value: '4', label: '4' },
				{ value: '5', label: '5' }
			],
			defaultValue: '1',
			hint: 'The first numbered page gets this number.'
		},
		{
			key: 'skipFirst',
			label: 'First page',
			type: 'select',
			choices: [
				{ value: 'no', label: 'Number it too' },
				{ value: 'yes', label: 'Leave it blank' }
			],
			defaultValue: 'yes',
			hint: 'Covers are usually left without a number.'
		}
	]
});
