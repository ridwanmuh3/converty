import type { PdfPageText, PdfTextItem } from './pdf-text';

export interface LineCell {
	x: number;
	width: number;
	text: string;
}

export interface Line {
	/** Column band the line belongs to; a table never spans two bands. */
	band: number;
	y: number;
	text: string;
	size: number;
	bold: boolean;
	italic: boolean;
	cells: LineCell[];
}

function median(values: number[]): number {
	if (!values.length) return 11;
	const sorted = [...values].sort((a, b) => a - b);
	return sorted[Math.floor(sorted.length / 2)];
}

const BOLD = /bold|black|heavy|demi|semib/i;
const ITALIC = /italic|oblique/i;

/**
 * Horizontal spans no item crosses. A word gap is a few points, a column gutter
 * is tens; measured against the page's own type size so the threshold travels
 * with the document.
 */
function gutters(items: PdfTextItem[], minWidth: number): [number, number][] {
	const events: [number, number][] = [];
	for (const item of items) {
		if (item.width <= 0) continue;
		events.push([item.x, 0], [item.x + item.width, 1]);
	}
	events.sort((a, b) => a[0] - b[0] || a[1] - b[1]);

	const found: [number, number][] = [];
	let coverage = 0;
	let blank = 0;
	for (const [position, kind] of events) {
		if (kind === 0) {
			if (coverage === 0) blank = position;
			coverage += 1;
		} else {
			coverage -= 1;
			if (coverage === 0 && position - blank >= minWidth) found.push([blank, position]);
		}
	}
	return found;
}

function bandLines(items: PdfTextItem[]): Line[] {
	const ordered = [...items].sort((a, b) => a.y - b.y || a.x - b.x);
	const groups: PdfTextItem[][] = [];
	for (const item of ordered) {
		const last = groups.at(-1);
		if (last && Math.abs(item.y - last[0].y) <= Math.max(2, item.fontHeight * 0.4)) last.push(item);
		else groups.push([item]);
	}

	return groups.map((group) => {
		const sorted = group.sort((a, b) => a.x - b.x);
		const cells: LineCell[] = [];
		let text = '';
		for (let index = 0; index < sorted.length; index++) {
			const item = sorted[index];
			const previous = sorted[index - 1];
			const gap = previous ? item.x - previous.x - previous.width : 0;
			const space = gap > Math.max(1, item.fontHeight * 0.16);
			if (!cells.length || gap > Math.max(12, item.fontHeight * 2)) {
				cells.push({ x: item.x, width: item.width, text: item.text });
			} else {
				const cell = cells[cells.length - 1];
				cell.text += (space ? ' ' : '') + item.text;
				cell.width = item.x + item.width - cell.x;
			}
			text += (space ? ' ' : '') + item.text;
		}

		let boldChars = 0;
		let italicChars = 0;
		let chars = 0;
		for (const item of sorted) {
			const length = item.text.trim().length;
			chars += length;
			if (BOLD.test(item.fontName)) boldChars += length;
			if (ITALIC.test(item.fontName)) italicChars += length;
		}

		return {
			band: 0,
			y: group[0].y,
			text: text.replace(/\s+/g, ' ').trim(),
			size: Math.max(...group.map((item) => item.fontHeight)),
			bold: boldChars * 2 > chars,
			italic: italicChars * 2 > chars,
			cells: cells.map((cell) => ({ ...cell, text: cell.text.trim() }))
		};
	});
}

function extent(line: Line): [number, number] {
	return [
		Math.min(...line.cells.map((cell) => cell.x)),
		Math.max(...line.cells.map((cell) => cell.x + cell.width))
	];
}

/**
 * A column of body text, not the cells of a ruled table, a caption, a stray
 * footer or a short side note. Prose wraps at the column edge, so a band's lines
 * are single runs of text that run most of the page's own text height; a table's
 * band breaks every row into separate cells.
 */
function isColumn(band: PdfTextItem[], page: PdfPageText, textSpan: number): boolean {
	const lines = bandLines(band);
	if (lines.length < 4) return false;
	const top = Math.min(...band.map((item) => item.y));
	const bottom = Math.max(...band.map((item) => item.y));
	if (bottom - top < textSpan * 0.5) return false;
	if (lines.filter((line) => line.cells.length === 1).length * 4 < lines.length * 3) return false;
	const widths = lines.map((line) => extent(line)[1] - extent(line)[0]);
	return median(widths) >= page.width * 0.18;
}

function split(items: PdfTextItem[], cuts: number[]): PdfTextItem[][] {
	const bands: PdfTextItem[][] = Array.from({ length: cuts.length + 1 }, () => []);
	for (const item of items) {
		let index = 0;
		while (index < cuts.length && item.x >= cuts[index]) index += 1;
		bands[index].push(item);
	}
	return bands;
}

/**
 * Split only on an unambiguous gutter. A centred title, a table's cell gaps and
 * an indented block all leave x-gaps, but none of them produce bands that each
 * read as a column of prose.
 *
 * A title that spans the gutter hides it, so the gutter is searched again with
 * the elements that cannot be column body text removed: oversized display type
 * first, then runs too wide for half the page.
 */
function columnBands(page: PdfPageText, items: PdfTextItem[]): PdfTextItem[][] | null {
	const body = median(items.map((item) => item.fontHeight));
	const textSpan =
		Math.max(...items.map((item) => item.y)) - Math.min(...items.map((item) => item.y));
	const pools: [PdfTextItem[], number][] = [
		[items, body * 1.5],
		[items.filter((item) => item.fontHeight <= body * 1.12), body * 1.5],
		[items.filter((item) => item.width < page.width * 0.55), body * 3]
	];

	for (const [pool, gutter] of pools) {
		const cuts = gutters(pool, Math.max(24, gutter)).map(([left, right]) => (left + right) / 2);
		for (const cut of cuts) {
			const bands = split(items, [cut]);
			if (bands.every((band) => band.length && isColumn(band, page, textSpan))) return bands;
		}
		// Three or more columns: every gutter on the page has to hold.
		if (cuts.length > 1) {
			const bands = split(items, cuts);
			if (bands.every((band) => band.length && isColumn(band, page, textSpan))) return bands;
		}
	}
	return null;
}

export function pageLines(page: PdfPageText): Line[] {
	const items = page.items.filter((item) => item.text.trim());
	if (!items.length) return [];
	const bands = columnBands(page, items) ?? [items];
	const lines: Line[] = [];
	bands.forEach((band, index) => {
		for (const line of bandLines(band)) {
			line.band = index;
			lines.push(line);
		}
	});
	return lines.filter(
		(line) => line.text && !(/^\d{1,3}$/.test(line.text) && line.y > page.height - 40)
	);
}
