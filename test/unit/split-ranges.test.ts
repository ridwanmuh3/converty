import { describe, expect, it } from 'vitest';
import { parseRanges } from '#lib/pipelines/split-pdf';

describe('parseRanges', () => {
	it('reads a single page as one-based input, zero-based output', () => {
		expect(parseRanges('3', 10)).toEqual([{ label: '3', pages: [2] }]);
	});

	it('expands a range inclusively', () => {
		expect(parseRanges('2-4', 10)).toEqual([{ label: '2-4', pages: [1, 2, 3] }]);
	});

	it('keeps the order the ranges were typed in', () => {
		const specs = parseRanges('7, 1-2', 10);
		expect(specs.map((spec) => spec.label)).toEqual(['7', '1-2']);
		expect(specs[0].pages).toEqual([6]);
		expect(specs[1].pages).toEqual([0, 1]);
	});

	it('tolerates whitespace around commas and hyphens', () => {
		expect(parseRanges(' 1 - 2 , 4 ', 10).map((spec) => spec.pages)).toEqual([[0, 1], [3]]);
	});

	it('ignores empty segments', () => {
		expect(parseRanges('1,,2,', 10).map((spec) => spec.label)).toEqual(['1', '2']);
	});

	it('refuses empty input with an example', () => {
		expect(() => parseRanges('   ', 10)).toThrow(/for example/i);
	});

	it('refuses a segment that is not a number or range', () => {
		expect(() => parseRanges('1-a', 10)).toThrow(/not a page range/i);
	});

	it('refuses page zero, because the UI is one-based', () => {
		expect(() => parseRanges('0', 10)).toThrow(/outside this document/i);
	});

	it('refuses a backwards range', () => {
		expect(() => parseRanges('5-2', 10)).toThrow(/outside this document/i);
	});

	it('names the real page count when a range runs past the end', () => {
		expect(() => parseRanges('8-12', 10)).toThrow(/use 1-10/);
	});

	it('singularises a one-page document', () => {
		expect(() => parseRanges('2', 1)).toThrow(/1 page;/);
	});

	it('accepts the whole document as one range', () => {
		const specs = parseRanges('1-10', 10);
		expect(specs[0].pages).toHaveLength(10);
	});
});
