import { baseName } from '#lib/core/format';
import type { Converter } from '#lib/core/types';
import { pageLines, type Line } from './pdf-layout';
import { assertHasText, assertLatin, readPdfText, type PdfPageText } from './pdf-text';

type Docx = typeof import('docx');

function median(values: number[]): number {
	if (!values.length) return 11;
	const sorted = [...values].sort((a, b) => a - b);
	return sorted[Math.floor(sorted.length / 2)];
}

/**
 * Cell widths in twips, scaled from the measured `cell.x` starts so the table
 * keeps the proportions it had on the page. A column runs to the next column's
 * start; the last has no neighbour, so it takes the column pitch when its own
 * text stops short of it.
 */
function columnWidths(rows: Line[], pageWidth: number): number[] {
	const starts = rows[0].cells.map((cell) => cell.x);
	const own = Math.max(...rows.map((row) => row.cells.at(-1)!.width));
	const pitch = starts.length > 1 ? starts[starts.length - 1] - starts[starts.length - 2] : 0;
	return starts.map((start, index) => {
		const span =
			index + 1 < starts.length
				? starts[index + 1] - start
				: Math.min(Math.max(own, pitch), pageWidth - start);
		return Math.max(200, Math.round(span * 20));
	});
}

export function buildSection(page: PdfPageText, lines: Line[], docx: Docx) {
	const { Paragraph, TextRun, Table, TableRow, TableCell, HeadingLevel, WidthType } = docx;
	const bodySize = median(lines.map((line) => line.size));
	const children: (InstanceType<typeof Paragraph> | InstanceType<typeof Table>)[] = [];
	const run = (text: string, line: Pick<Line, 'size' | 'bold' | 'italic'>) =>
		new TextRun({
			text,
			bold: line.bold,
			italics: line.italic ? true : undefined,
			size: Math.round(line.size * 2)
		});
	const paragraph = (line: Pick<Line, 'text' | 'size' | 'bold' | 'italic'>, heading = false) =>
		new Paragraph({
			heading: heading ? HeadingLevel.HEADING_2 : undefined,
			spacing: { after: heading ? 160 : 120, line: 276 },
			children: [
				new TextRun({
					text: line.text,
					bold: heading || line.bold,
					italics: line.italic ? true : undefined,
					size: Math.round(line.size * 2)
				})
			]
		});

	// Adjacent lines merge into one paragraph, and into one run for as long as the
	// font weight matches, so a plain page keeps a single run per paragraph while
	// a page mixing bold and regular type keeps both.
	let buffer: { text: string; bold: boolean; italic: boolean }[] = [];
	let previous: Line | undefined;
	const add = (line: Line, text = line.text) => {
		const last = buffer.at(-1);
		if (last && last.bold === line.bold && last.italic === line.italic) last.text += ` ${text}`;
		else buffer.push({ text, bold: line.bold, italic: line.italic });
	};
	const flush = () => {
		if (!buffer.length) return;
		children.push(
			new Paragraph({
				spacing: { after: 120, line: 276 },
				children: buffer.map((part) =>
					run(part.text, { size: bodySize, bold: part.bold, italic: part.italic })
				)
			})
		);
		buffer = [];
	};

	for (let i = 0; i < lines.length;) {
		const line = lines[i];
		// ponytail: only repeated, aligned cells inside one column band become a
		// table; a two-column page is read column by column, never as a table.
		if (line.cells.length >= 2) {
			let end = i + 1;
			while (
				end < lines.length &&
				lines[end].band === line.band &&
				lines[end].cells.length === line.cells.length &&
				lines[end].cells.every((cell, column) => Math.abs(cell.x - line.cells[column].x) < 8) &&
				lines[end].y - lines[end - 1].y < bodySize * 3.5
			)
				end++;
			if (end - i >= 3) {
				flush();
				const widths = columnWidths(lines.slice(i, end), page.width);
				children.push(
					new Table({
						width: { size: 100, type: WidthType.PERCENTAGE },
						columnWidths: widths,
						rows: lines.slice(i, end).map(
							(row) =>
								new TableRow({
									children: row.cells.map(
										(cell, column) =>
											new TableCell({
												width: { size: widths[column], type: WidthType.DXA },
												children: [
													paragraph({
														text: cell.text,
														size: row.size,
														bold: row.bold,
														italic: row.italic
													})
												]
											})
									)
								})
						)
					})
				);
				i = end;
				previous = undefined;
				continue;
			}
		}

		const heading =
			line.size > bodySize * 1.22 &&
			line.text.length <= 80 &&
			!/[.,;:]$/.test(line.text) &&
			line.text.split(' ').length <= 12;
		if (heading) {
			flush();
			children.push(paragraph(line, true));
		} else if (!buffer.length || !previous) add(line);
		else if (previous.band !== line.band || line.y - previous.y > bodySize * 1.9) {
			flush();
			add(line);
		} else if (buffer[buffer.length - 1].text.endsWith('-') && /^[a-z]/.test(line.text)) {
			buffer[buffer.length - 1].text = buffer[buffer.length - 1].text.slice(0, -1) + line.text;
		} else add(line);
		previous = line;
		i++;
	}
	flush();

	// The measured left offset is the page's real margin; it can be tiny.
	const starts = page.items.filter((item) => item.text.trim()).map((item) => item.x);
	const left = starts.length ? Math.max(0, Math.min(...starts)) : 0;
	return {
		properties: {
			page: {
				size: { width: Math.round(page.width * 20), height: Math.round(page.height * 20) },
				margin: { left: Math.round(left * 20), right: 720, top: 720, bottom: 720 }
			}
		},
		children: children.length ? children : [new Paragraph('')]
	};
}

export const convertPdfToDocx: Converter = async (file, ctx) => {
	ctx.onPhase?.('Extracting text');
	const pdf = await readPdfText(file, (fraction) => ctx.onProgress(fraction * 0.7), ctx.signal);
	ctx.onPhase?.('Building Word document');
	assertHasText(pdf, file);
	const pages = pdf.pages.map(pageLines);
	if (!pages.some((lines) => lines.length))
		throw new Error(`“${file.name}” contains no extractable text.`);
	for (const lines of pages) for (const line of lines) assertLatin(line.text, file.name);

	const docx = await import('docx');
	const sections = pdf.pages.map((page, index) => buildSection(page, pages[index], docx));
	const document = new docx.Document({
		creator: 'Browser file converter (local)',
		title: baseName(file.name),
		sections
	});
	ctx.onProgress(0.9);
	const blob = await docx.Packer.toBlob(document);
	ctx.onProgress(1);
	return { blob, meta: { pages: pdf.numPages } };
};
