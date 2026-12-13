import { describe, expect, it } from 'vitest';
import { pageLines } from '#lib/pipelines/pdf-layout';
import type { PdfPageText, PdfTextItem } from '#lib/pipelines/pdf-text';

const PAGE = { pageNumber: 1, width: 595, height: 842 };

const item = (
	text: string,
	x: number,
	y: number,
	width: number,
	overrides: Partial<PdfTextItem> = {}
): PdfTextItem => ({
	text,
	x,
	y,
	width,
	height: 11,
	fontHeight: 11,
	fontName: 'Helvetica',
	...overrides
});

/** Two columns of prose: five wrapped lines each, a real gutter between them. */
function twoColumnPage(): PdfPageText {
	const items: PdfTextItem[] = [];
	for (let row = 0; row < 5; row += 1) {
		const y = 100 + row * 14;
		items.push(item('left column line', 40, y, 220));
		items.push(item('right column line', 320, y, 220));
	}
	return { ...PAGE, items };
}

/** A ruled table: three rows of three aligned cells across the whole page. */
function tablePage(): PdfPageText {
	const items: PdfTextItem[] = [];
	for (let row = 0; row < 4; row += 1) {
		const y = 100 + row * 20;
		items.push(item('Design', 40, y, 70));
		items.push(item('Done', 220, y, 45));
		items.push(item('Notes', 430, y, 55));
	}
	return { ...PAGE, items };
}

describe('pageLines', () => {
	it('returns nothing for a page with no text', () => {
		expect(pageLines({ ...PAGE, items: [] })).toEqual([]);
	});

	it('reads a two-column page column by column', () => {
		const lines = pageLines(twoColumnPage());
		// Left column first, then right: the first five lines are the left side.
		expect(lines.slice(0, 5).every((line) => line.text === 'left column line')).toBe(true);
		expect(lines.slice(5).every((line) => line.text === 'right column line')).toBe(true);
	});

	it('gives each column its own band', () => {
		const bands = new Set(pageLines(twoColumnPage()).map((line) => line.band));
		expect(bands.size).toBe(2);
	});

	it('keeps one band for a single-column page', () => {
		const page: PdfPageText = {
			...PAGE,
			items: Array.from({ length: 6 }, (_, row) =>
				item('a single column of prose that wraps', 60, 100 + row * 14, 470)
			)
		};
		expect(new Set(pageLines(page).map((line) => line.band)).size).toBe(1);
	});

	it('does not invent columns out of a table', () => {
		const lines = pageLines(tablePage());
		expect(new Set(lines.map((line) => line.band)).size).toBe(1);
	});

	it('marks table rows as multi-cell lines', () => {
		const lines = pageLines(tablePage());
		expect(lines[0].cells).toHaveLength(3);
		expect(lines[0].cells.map((cell) => cell.text)).toEqual(['Design', 'Done', 'Notes']);
	});

	it('orders tab-separated items into cells by x', () => {
		const page: PdfPageText = {
			...PAGE,
			items: [item('second', 300, 200, 50), item('first', 40, 200, 50)]
		};
		const [line] = pageLines(page);
		expect(line.cells.map((cell) => cell.text)).toEqual(['first', 'second']);
	});

	it('joins words that are close together into one run of text', () => {
		const page: PdfPageText = {
			...PAGE,
			items: [item('Hello', 40, 200, 26), item('world', 68, 200, 26)]
		};
		expect(pageLines(page)[0].text).toBe('Hello world');
	});

	it('drops a bare page number in the footer', () => {
		const page: PdfPageText = {
			...PAGE,
			items: [item('Body text on the page', 40, 200, 150), item('7', 290, PAGE.height - 20, 6)]
		};
		const texts = pageLines(page).map((line) => line.text);
		expect(texts).toContain('Body text on the page');
		expect(texts).not.toContain('7');
	});

	it('keeps a number that is part of the body', () => {
		const page: PdfPageText = {
			...PAGE,
			items: [item('7', 40, 300, 6)]
		};
		expect(pageLines(page).map((line) => line.text)).toContain('7');
	});

	it('reports bold and italic from the resolved font name', () => {
		const page: PdfPageText = {
			...PAGE,
			items: [item('Bold statement', 40, 200, 120, { fontName: 'Helvetica-Bold' })]
		};
		const [line] = pageLines(page);
		expect(line.bold).toBe(true);
		expect(line.italic).toBe(false);
	});
});
