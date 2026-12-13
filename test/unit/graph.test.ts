import { describe, expect, it } from 'vitest';
import { TOOLS, getTool } from '#lib/tools';
import {
	outputChoicesFor,
	outputsFor,
	popularTools,
	relatedTools,
	toolsByCategory,
	toolsForKind,
	validateManifestInvariants
} from '#lib/tools/graph';

const slugs = (rows: Array<{ tool: { slug: string } }>) => rows.map((row) => row.tool.slug);

describe('manifest invariants', () => {
	it('accepts the shipped manifest', () => {
		expect(() => validateManifestInvariants(TOOLS)).not.toThrow();
	});

	it('rejects a duplicate slug', () => {
		const broken = [TOOLS[0], { ...TOOLS[1], slug: TOOLS[0].slug }];
		expect(() => validateManifestInvariants(broken as never)).toThrow(/duplicate tool slug/i);
	});

	it('rejects a tool with no stated limitations', () => {
		const broken = [{ ...TOOLS[0], copy: { ...TOOLS[0].copy, limitations: [] } }];
		expect(() => validateManifestInvariants(broken as never)).toThrow(/at least one limitation/i);
	});

	it('rejects an extension written with a dot or in capitals', () => {
		const dotted = [{ ...TOOLS[0], input: { ...TOOLS[0].input, extensions: ['.pdf'] } }];
		expect(() => validateManifestInvariants(dotted as never)).toThrow(/invalid extension/i);

		const caps = [{ ...TOOLS[0], input: { ...TOOLS[0].input, extensions: ['PDF'] } }];
		expect(() => validateManifestInvariants(caps as never)).toThrow(/invalid extension/i);
	});

	it('rejects a select option whose default is not one of its choices', () => {
		const broken = [
			{
				...TOOLS[0],
				options: [
					{
						key: 'format',
						label: 'Format',
						type: 'select',
						defaultValue: 'gif',
						choices: [{ value: 'png', label: 'PNG' }]
					}
				]
			}
		];
		expect(() => validateManifestInvariants(broken as never)).toThrow(/not in choices/i);
	});

	it('rejects an invalid memory weight', () => {
		const broken = [{ ...TOOLS[0], memoryWeight: 9 }];
		expect(() => validateManifestInvariants(broken as never)).toThrow(/memoryWeight/i);
	});
});

describe('outputsFor', () => {
	it('offers every tool that accepts a PDF', () => {
		const result = slugs(outputsFor('pdf', TOOLS));
		expect(result).toContain('merge-pdf');
		expect(result).toContain('pdf-to-word');
		expect(result).toContain('watermark-pdf');
	});

	it('never offers a tool that does not accept the kind', () => {
		expect(slugs(outputsFor('pdf', TOOLS))).not.toContain('heic-to-jpg');
	});

	it('returns nothing for a kind no tool accepts', () => {
		expect(outputsFor('unknown', TOOLS)).toEqual([]);
	});

	it('is empty-safe with an empty manifest', () => {
		expect(outputsFor('pdf', [])).toEqual([]);
	});
});

describe('outputChoicesFor', () => {
	it('collapses jpg and jpeg into a single choice', () => {
		const exts = outputChoicesFor('jpeg', 'jpg', TOOLS).map((choice) => choice.ext);
		expect(new Set(exts).size).toBe(exts.length);
	});

	it('separates docx from xlsx even though both are zip files', () => {
		const docx = outputChoicesFor('zip', 'docx', TOOLS).map((choice) => choice.tool.slug);
		const xlsx = outputChoicesFor('zip', 'xlsx', TOOLS).map((choice) => choice.tool.slug);
		expect(docx).toContain('word-to-pdf');
		expect(docx).not.toContain('excel-to-pdf');
		expect(xlsx).toContain('excel-to-pdf');
	});

	it('gives a finished PDF somewhere to go, which is what chaining needs', () => {
		const choices = outputChoicesFor('pdf', 'pdf', TOOLS);
		const targets = choices.map((choice) => choice.ext);
		expect(targets).toContain('docx');
		expect(targets).toContain('jpg');
	});

	it('offers nothing for a ZIP, because a ZIP has no valid next tool', () => {
		expect(outputChoicesFor('zip', 'zip', TOOLS)).toEqual([]);
	});

	it('never offers a tool that excludes itself from the chooser', () => {
		const selfExcluded = TOOLS.filter(
			(tool) => tool.excludeFromChooser && tool.input.kinds.includes('pdf')
		);
		expect(selfExcluded.length).toBeGreaterThan(0);
		const offered = new Set(
			outputChoicesFor('pdf', 'pdf', TOOLS).map((choice) => choice.tool.slug)
		);
		for (const tool of selfExcluded) expect(offered.has(tool.slug)).toBe(false);
	});
});

describe('toolsForKind and categories', () => {
	it('keeps every returned tool kinds list honest', () => {
		for (const tool of toolsForKind('png', TOOLS)) expect(tool.input.kinds).toContain('png');
	});

	it('groups by category without losing a tool', () => {
		const grouped = ['audio', 'image', 'document'].flatMap((category) =>
			toolsByCategory(category as never, TOOLS).map((tool) => tool.slug)
		);
		expect(new Set(grouped).size).toBe(TOOLS.length);
	});
});

describe('relatedTools and popularTools', () => {
	it('relates a PDF tool to another PDF tool', () => {
		const related = relatedTools(getTool('merge-pdf')!, TOOLS);
		expect(related.length).toBeGreaterThan(0);
		expect(related.map((tool) => tool.slug)).not.toContain('merge-pdf');
	});

	it('respects the limit', () => {
		expect(relatedTools(getTool('merge-pdf')!, TOOLS, 2)).toHaveLength(2);
	});

	it('returns only real manifest entries as popular tools', () => {
		const popular = popularTools(TOOLS);
		expect(popular.length).toBeGreaterThan(0);
		for (const tool of popular) expect(TOOLS).toContain(tool);
	});
});
