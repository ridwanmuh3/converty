import type { jsPDF } from 'jspdf';
import type { CellHookData } from 'jspdf-autotable';
import {
	PT_MM,
	type Block,
	type Cell,
	type DocModel,
	type Geometry,
	type ImageBlock,
	type Paragraph,
	type RunStyle,
	type Section,
	type TableBlock
} from './model';

/* ------------------------------------------------------------------ */
/* font resolution                                                     */
/* ------------------------------------------------------------------ */

/** Core PDF font families WinAnsi can honour, by document font name. */
function coreFamily(family: string): 'helvetica' | 'times' | 'courier' {
	const f = family.toLowerCase();
	if (/(times|georgia|garamond|cambria|serif)/.test(f)) return 'times';
	if (/(courier|consolas|mono)/.test(f)) return 'courier';
	return 'helvetica';
}

interface FontRegistry {
	/** family key jsPDF knows, or null when the family has no embedded file. */
	familyOf(style: RunStyle): string | null;
	styleOf(style: RunStyle): 'normal' | 'bold' | 'italic' | 'bolditalic';
}

/**
 * Families present in the DOCX font table AND carrying an embedded TTF get
 * embedded; everything else maps onto the three WinAnsi core families.
 */
function buildFontRegistry(model: DocModel, doc: jsPDF): FontRegistry {
	const embedded = new Map<string, string>(); // lowercased family -> jsPDF family key

	for (const [family, slots] of model.fonts) {
		const present = Object.values(slots).filter(Boolean);
		if (present.length === 0) continue;
		const key = `emb${embedded.size}_${family.replace(/[^A-Za-z0-9]/g, '')}`;
		try {
			for (const [style, entry] of Object.entries(slots)) {
				if (!entry) continue;
				let bin = '';
				const CHUNK = 0x8000;
				for (let i = 0; i < entry.bytes.length; i += CHUNK) {
					bin += String.fromCharCode(...entry.bytes.subarray(i, i + CHUNK));
				}
				doc.addFileToVFS(entry.fileName, btoa(bin));
				doc.addFont(entry.fileName, key, style as 'normal');
			}
			embedded.set(family.toLowerCase(), key);
		} catch {
			// Unparseable font (variable/CFF/odd cmap) — fall back to core fonts.
		}
	}

	return {
		familyOf(style) {
			return embedded.get(style.family.toLowerCase()) ?? null;
		},
		styleOf(style) {
			if (style.bold && style.italic) return 'bolditalic';
			if (style.bold) return 'bold';
			if (style.italic) return 'italic';
			return 'normal';
		}
	};
}

function applyFont(doc: jsPDF, fonts: FontRegistry, style: RunStyle): void {
	const embeddedFamily = fonts.familyOf(style);
	if (embeddedFamily) {
		// Missing style slot inside an embedded family: fall back to that
		// family's normal weight rather than switching typeface mid-line.
		doc.setFont(embeddedFamily, fonts.styleOf(style));
	} else {
		doc.setFont(coreFamily(style.family), fonts.styleOf(style));
	}
}

/* ------------------------------------------------------------------ */
/* line building                                                       */
/* ------------------------------------------------------------------ */

interface Token {
	text: string;
	style: RunStyle;
	width: number;
	/** Trailing whitespace token produced by the source. */
	space: boolean;
	/** PAGE/NUMPAGES field; resolved against the current page while drawing. */
	field?: 'page' | 'total';
	/** Hyperlink target, when the source run was inside `w:hyperlink`. */
	link?: string;
}

interface Line {
	tokens: Token[];
	width: number;
	/** Height of the tallest run on the line, mm. */
	maxHeight: number;
}

const TAB_MM = 12.7;

/** Accessible blue for link text, since PDF link state is invisible without it. */
const LINK_COLOR: [number, number, number] = [5, 99, 193];

function buildLines(
	para: Paragraph,
	measure: (text: string, style: RunStyle) => number,
	availWidth: number
): Line[] {
	// Flatten atoms into word/space tokens first.
	type Raw = {
		text: string;
		style: RunStyle;
		isSpace: boolean;
		isBreak: boolean;
		field?: 'page' | 'total';
		link?: string;
	};
	const raw: Raw[] = [];
	for (const atom of para.atoms) {
		if (atom.kind === 'nl') {
			raw.push({ text: '', style: paraDefaultStyle(para), isSpace: false, isBreak: true });
			continue;
		}
		if (atom.kind === 'tab') {
			raw.push({ text: '\t', style: atom.style, isSpace: false, isBreak: false });
			continue;
		}
		if (atom.kind === 'text' || atom.kind === 'field') {
			const value = atom.kind === 'text' ? atom.text : '';
			const style = atom.style;
			if (atom.kind === 'field') {
				// Field value is substituted at draw time; '00' reserves its width.
				raw.push({ text: '00', style, isSpace: false, isBreak: false, field: atom.which });
				continue;
			}
			const parts = value.split(/([ \u00A0]+)/);
			for (const part of parts) {
				if (!part) continue;
				raw.push({
					text: part,
					style,
					isSpace: /^[ \u00A0]+$/.test(part),
					isBreak: false,
					link: atom.link
				});
			}
		}
	}

	const measureToken = (item: Raw): number => {
		if (item.text === '\t') return TAB_MM; // simplified tab stop
		return measure(item.text, item.style);
	};

	const lines: Line[] = [];
	let current: Line = { tokens: [], width: 0, maxHeight: 0 };
	let x = 0;

	const pushLine = () => {
		// Trailing spaces do not count toward justification width.
		let width = 0;
		let lastVisible = current.tokens.length - 1;
		while (lastVisible >= 0 && current.tokens[lastVisible].space) lastVisible -= 1;
		for (let i = 0; i <= lastVisible; i += 1) width += current.tokens[i].width;
		lines.push({ ...current, width });
		current = { tokens: [], width: 0, maxHeight: 0 };
		x = 0;
	};

	for (const item of raw) {
		if (item.isBreak) {
			pushLine();
			continue;
		}
		const width = measureToken(item);
		const height = item.style.sizePt * PT_MM * (item.style.vert === 'base' ? 1 : 0.7);

		if (!current.tokens.length && item.isSpace) continue; // no line-leading spaces
		if (x > 0 && x + width > availWidth && !item.isSpace) {
			// strip trailing spaces from the finished line
			while (current.tokens.length && current.tokens[current.tokens.length - 1].space) {
				current.tokens.pop();
			}
			pushLine();
		}

		current.tokens.push({
			text: item.text,
			style: item.style,
			width,
			space: item.isSpace,
			field: item.field,
			link: item.link
		});
		current.maxHeight = Math.max(current.maxHeight, height);
		x += width;
	}
	if (current.tokens.length) pushLine();
	return lines.length ? lines : [{ tokens: [], width: 0, maxHeight: 0 }];
}

function paraDefaultStyle(para: Paragraph): RunStyle {
	for (const atom of para.atoms) {
		if (atom.kind === 'text' || atom.kind === 'tab' || atom.kind === 'field') return atom.style;
	}
	return {
		family: 'Calibri',
		bold: false,
		italic: false,
		underline: false,
		strike: false,
		vert: 'base',
		sizePt: para.sizePt || 11,
		color: [25, 31, 40]
	};
}

/* ------------------------------------------------------------------ */
/* renderer                                                            */
/* ------------------------------------------------------------------ */

/**
 * Something the document asked for that the PDF cannot carry. The conversion
 * still succeeds; the caller is expected to show these to the user, because a
 * silent drop is what makes a file "convert but look wrong".
 */
export interface RenderNotice {
	kind: 'image' | 'running-part';
	message: string;
}

export interface RenderOptions {
	pageSize?: string;
	/**
	 * Page count for NUMPAGES. A string is the placeholder token patched after
	 * layout, which is what makes a single pass possible.
	 */
	totalPages?: number | string;
}

export function resolveGeometry(docGeo: Geometry, pageSize: string | undefined): Geometry {
	if (pageSize === 'a4') return { ...docGeo, wMm: 210, hMm: 297 };
	if (pageSize === 'letter') return { ...docGeo, wMm: 215.9, hMm: 279.4 };
	return { ...docGeo };
}

/** Largest size with the source aspect ratio that fits the box, or null. */
function fitWithin(w: number, h: number, boxW: number, boxH: number): { w: number; h: number } | null {
	if (w <= 0 || h <= 0 || boxW <= 0 || boxH <= 0) return null;
	const scale = Math.min(1, boxW / w, boxH / h);
	return { w: w * scale, h: h * scale };
}

const TABLE_FONT_PT = 9;
const TABLE_PAD_MM = 1.8;

export async function renderDocx(
	model: DocModel,
	doc: jsPDF,
	ctx: {
		options: RenderOptions;
		onProgress: (fraction: number) => void;
		signal: AbortSignal;
		sourceName: string;
	},
	runAutoTable: (options: Record<string, unknown>) => void
): Promise<RenderNotice[]> {
	const fonts = buildFontRegistry(model, doc);

	/** measure with the right font active */
	const measureCache = new Map<string, number>();
	const measure = (text: string, style: RunStyle): number => {
		const key = `${style.family}|${style.bold}|${style.italic}|${style.sizePt}|${text}`;
		const hit = measureCache.get(key);
		if (hit !== undefined) return hit;
		applyFont(doc, fonts, style);
		doc.setFontSize(style.sizePt);
		const width = doc.getTextWidth(text);
		measureCache.set(key, width);
		return width;
	};

	const check = () => {
		if (ctx.signal.aborted) throw new DOMException('Aborted', 'AbortError');
	};

	let pageWidth = doc.internal.pageSize.getWidth();
	let pageHeight = doc.internal.pageSize.getHeight();

	/** Tracks the current vertical position; resets per page/section. */
	let y = 0;
	let contentWidth = 0;
	let margin = 0;
	let bottomLimit = 0;
	/** Where the page body may start, i.e. below a header that outgrew its band. */
	let bodyTop = 0;

	let currentPageGeom: Geometry | null = null;
	/** 1-based page number of the page currently being drawn. */
	let pageNo = 1;
	/** autoTable may add pages behind our back; ask jsPDF when it can. */
	const currentPageNo = (): number => {
		const info = (doc as unknown as { getCurrentPageInfo?: () => { pageNumber?: number } })
			.getCurrentPageInfo?.();
		return info?.pageNumber ?? pageNo;
	};

	/** Counts images jsPDF refused so the caller can report them once. */
	let droppedImages = 0;
	/** Set when a header/footer block did not fit its repeating band. */
	let clippedRunningPart = false;

	/**
	 * jsPDF's decoders reject some encodings Word writes (truncated PNG data,
	 * CMYK JPEGs). The page must still be produced, but the loss is counted.
	 */
	const drawImage = (block: ImageBlock, x: number, yTop: number, w: number, h: number): boolean => {
		try {
			doc.addImage(block.dataUrl, block.format, x, yTop, w, h);
			return true;
		} catch {
			droppedImages += 1;
			return false;
		}
	};

	/** Fits an image into a box and draws it; returns the height it used. */
	const placeImage = (block: ImageBlock, x: number, yTop: number, boxW: number, boxH: number): number => {
		const size = fitWithin(block.wMm, block.hMm, boxW, boxH);
		if (!size) return 0;
		return drawImage(block, x, yTop, size.w, size.h) ? size.h : 0;
	};

	/** Applies a page's geometry to the cursor and decorates it. */
	const enterPage = (geo: Geometry, section: Section) => {
		pageWidth = geo.wMm;
		pageHeight = geo.hMm;
		margin = geo.leftMm;
		contentWidth = geo.wMm - geo.leftMm - geo.rightMm;
		bottomLimit = geo.hMm - geo.bottomMm;
		y = geo.topMm;
		const band = drawRunningParts(section, geo);
		bodyTop = band.top;
		y = band.top;
		bottomLimit = band.bottom;
	};

	const startSection = (section: Section, firstOfDocument: boolean) => {
		const geo = resolveGeometry(section.geo, ctx.options.pageSize);
		currentPageGeom = geo;
		if (!firstOfDocument) {
			doc.addPage([geo.wMm, geo.hMm]);
			pageNo += 1;
		}
		enterPage(geo, section);
	};

	const newPage = (section: Section) => {
		const geo = currentPageGeom!;
		doc.addPage([geo.wMm, geo.hMm]);
		pageNo += 1;
		enterPage(geo, section);
	};

	/**
	 * Header/footer blocks: drawn at fixed offsets on every page. Returns where
	 * the running part actually ended, so a header taller than the top margin
	 * pushes the body down instead of being overwritten by it.
	 */
	const drawRunningParts = (section: Section, geo: Geometry): { top: number; bottom: number } => {
		const savedY = y;
		const bodyLimit = geo.hMm - geo.bottomMm;
		// The footer's anchor is fixed, so its top edge is the body's real floor.
		const footerAnchor = pageHeight - geo.footerMm - 4;
		let top = geo.topMm;
		if (section.header.length) {
			y = geo.headerMm;
			drawRunningBlocks(section.header, geo, footerAnchor);
			top = Math.max(geo.topMm, y);
		}
		if (section.footer.length) {
			y = footerAnchor;
			drawRunningBlocks(section.footer, geo, pageHeight - 2);
		}
		y = savedY; // running parts never move the body cursor
		return {
			top,
			bottom: section.footer.length ? Math.min(bodyLimit, footerAnchor) : bodyLimit
		};
	};

	/**
	 * Header/footer content: paragraphs flow, images are shrunk into the band
	 * they have, tables are flattened to rows. A real autoTable here could add
	 * pages while a page is still being decorated.
	 */
	const drawRunningBlocks = (blocks: Block[], geo: Geometry, limit: number) => {
		(globalThis as unknown as { __runDebug?: unknown[] }).__runDebug = [
			...((globalThis as unknown as { __runDebug?: unknown[] }).__runDebug ?? []),
			{ kinds: blocks.map((block) => block.kind), limit }
		];
		for (const block of blocks) {
			if (block.kind === 'pagebreak') continue;
			if (block.kind === 'p') {
				drawParagraph(block, geo.leftMm, contentWidth, geo, () => {}, true);
				continue;
			}
			// A running part may not spill past its band: the body is positioned
			// from where it ends, so unbounded growth would swallow the page.
			const room = limit - y;
			if (block.kind === 'img') {
				const used = room > 0 ? placeImage(block, geo.leftMm, y, contentWidth, room) : 0;
				if (used === 0) clippedRunningPart = true;
				y += used;
				continue;
			}
			drawFlattenedTable(block, geo, limit);
		}
	};

	const ensureSpace = (height: number, section: Section) => {
		if (y + height > bottomLimit) newPage(section);
	};

	/** Draws one paragraph at the current y, honouring indents and alignment. */
	const drawParagraph = (
		para: Paragraph,
		x0: number,
		avail: number,
		geo: Geometry,
		onNewPage: (section: Section) => void,
		running = false
	) => {
		const indentLeft = Math.max(0, Math.min(para.leftMm, avail * 0.5));
		const indentRight = Math.max(0, Math.min(para.rightMm, avail * 0.5));
		const lineIndent = indentLeft;
		const lineAvail = avail - indentLeft - indentRight;
		const firstIndent = Math.max(0, Math.min(para.firstMm, lineAvail * 0.4));
		const hanging = para.marker ? Math.min(para.marker.hangingMm, lineAvail * 0.4) : 0;

		const lines = buildLines(para, measure, lineAvail - firstIndent);

		if (!running) y += para.beforeMm;

		for (let li = 0; li < lines.length; li += 1) {
			const line = lines[li];
			const lineH = (line.maxHeight || para.sizePt * PT_MM) * para.lineMul;

			if (!running) {
				if (y + lineH > bottomLimit) onNewPage(currentSection!);
			}

			const baseline = y + lineH * 0.8;
			let x = x0 + lineIndent + (li === 0 ? firstIndent : 0);

			// list marker sits in the hanging zone before the first line
			if (para.marker && li === 0) {
				const style = paraDefaultStyle(para);
				applyFont(doc, fonts, style);
				doc.setFontSize(style.sizePt);
				doc.setTextColor(style.color[0], style.color[1], style.color[2]);
				const markerX = x0 + lineIndent - hanging;
				doc.text(para.marker.text, markerX, baseline);
			}

			// justified: distribute extra space between tokens (except last line)
			const justify = para.align === 'justify' && li < lines.length - 1 && line.tokens.length > 1;
			let extra = 0;
			let gaps = 0;
			if (justify) {
				gaps = line.tokens.filter((t) => !t.space).length - 1;
				if (gaps > 0) extra = Math.max(0, (lineAvail - line.width) / gaps);
			}
			if (para.align === 'center') x += Math.max(0, (lineAvail - line.width) / 2);
			else if (para.align === 'right') x += Math.max(0, lineAvail - line.width);

			for (const token of line.tokens) {
				if (token.space && extra > 0 && gaps > 0) {
					x += extra;
					gaps -= 1;
				}
				if (token.text === '\t') {
					x = Math.ceil((x + 0.01) / TAB_MM) * TAB_MM;
					continue;
				}
				applyFont(doc, fonts, token.style);
				doc.setFontSize(token.style.sizePt);
				const color = token.link ? LINK_COLOR : token.style.color;
				doc.setTextColor(color[0], color[1], color[2]);

				let drawX = x;
				let drawY = baseline;
				let size = token.style.sizePt;
				if (token.style.vert !== 'base') {
					size = token.style.sizePt * 0.65;
					doc.setFontSize(size);
					drawY += token.style.vert === 'super' ? -size * PT_MM * 0.35 : size * PT_MM * 0.25;
				}

				const display = token.field
					? token.field === 'page'
						? String(currentPageNo())
						: String(ctx.options.totalPages ?? '00')
					: token.text;
				if (!token.space) {
					doc.text(display, drawX, drawY);
					const w = token.width;
					if (token.style.underline || token.style.strike || token.link) {
						const lw = Math.max(0.15, size / 40);
						doc.setLineWidth(lw);
						doc.setDrawColor(color[0], color[1], color[2]);
						const ly =
							token.style.underline || token.link
								? drawY + size * PT_MM * 0.12
								: drawY - size * PT_MM * 0.3;
						doc.line(drawX, ly, drawX + w, ly);
					}
					// Internal anchors have no destination page in the output, so
					// only absolute targets become annotations.
					if (token.link && /^https?:/i.test(token.link)) {
						doc.link(drawX, drawY - size * PT_MM * 0.85, w, size * PT_MM * 1.15, {
							url: token.link
						});
					}
				}
				x += token.width;
			}

			y += lineH;
		}
		if (!running) y += para.afterMm;
	};

	/* ---------------- tables ---------------- */

	/** Line count used to size a cell before autoTable wraps it. */
	const textLines = (text: string, width: number): number => {
		let count = 0;
		for (const line of text.split(/\r\n|\r|\n/)) {
			count += Math.max(1, (doc.splitTextToSize(line, width) as string[]).length);
		}
		return Math.max(1, count);
	};

	const tableStyle = (table: TableBlock): RunStyle => paraDefaultStyleOfTable(table);

	/**
	 * Header/footer tables become rows of text: their cells have no grid to sit
	 * in, and dropping them is exactly the silence this renderer must not have.
	 */
	const drawFlattenedTable = (table: TableBlock, geo: Geometry, limit: number) => {
		const style = tableStyle(table);
		const rowHeight = TABLE_FONT_PT * PT_MM * 1.4;
		applyFont(doc, fonts, { ...style, sizePt: TABLE_FONT_PT });
		doc.setFontSize(TABLE_FONT_PT);
		doc.setTextColor(style.color[0], style.color[1], style.color[2]);
		for (const row of table.rows) {
			const text = row
				.filter((cell) => !cell.skip)
				.map((cell) => cellText(cell).replace(/\s*\n\s*/g, ' ').trim())
				.filter((value) => value !== '')
				.join('  |  ');
			if (!text) continue;
			for (const line of doc.splitTextToSize(text, contentWidth) as string[]) {
				// The band is fixed: a repeating header cannot push the page body
				// down, so what does not fit is counted and reported instead.
				if (y + rowHeight > limit) {
					clippedRunningPart = true;
					return;
				}
				y += rowHeight;
				doc.text(line, geo.leftMm, y);
			}
		}
	};

	/** Images a cell holds, including through one level of nested table. */
	const drawTable = (table: TableBlock, geo: Geometry, section: Section) => {
		const grid = table.rows.map((row) => row.filter((cell) => !cell.skip));
		if (!grid.length) return;

		type RowCell =
			| string
			| { content: string; styles?: Record<string, unknown>; colSpan?: number; rowSpan?: number };
		const rows: RowCell[][] = [];
		const headerRow = table.header ? 0 : -1;
		const style = tableStyle(table);

		// column widths from tblGrid, scaled to the content box
		const widths = grid[0].flatMap((cell) => {
			const per = cell.wMm / Math.max(1, cell.colSpan);
			return Array.from({ length: cell.colSpan }, () => per);
		});
		const sum = widths.reduce((a, b) => a + b, 0);
		const scale = sum > 0 ? Math.min(1, contentWidth / sum) : 1;
		const columnStyles: Record<string, unknown> = {};
		widths.forEach((w, i) => {
			columnStyles[String(i)] = { cellWidth: w * scale };
		});

		/** Width of the cell at `index`, counting the columns it spans. */
		const widthOf = (cells: Cell[], index: number): number => {
			let column = 0;
			for (let i = 0; i < index; i += 1) column += cells[i].colSpan;
			let width = 0;
			for (let k = 0; k < cells[index].colSpan; k += 1) width += (widths[column + k] ?? 0) * scale;
			return width > 0 ? width : contentWidth / Math.max(1, cells.length);
		};

		const lineHeightMm =
			(TABLE_FONT_PT / doc.internal.scaleFactor) * doc.getLineHeightFactor();
		// A single row cannot be taller than the page, so cell images get a share
		// of the content box instead of their requested size.
		const imageBudget = Math.max(24, (bottomLimit - geo.topMm) * 0.45);

		/** Cells that need drawing after autoTable paints their text. */
		const imageCells = new Map<
			object,
			{ placed: { image: ImageBlock; w: number; h: number }[]; textHeight: number }
		>();

		for (const cells of grid) {
			rows.push(
				cells.map((cell, index) => {
					const content = cellText(cell).slice(0, 4000);
					const cellStyles: Record<string, unknown> = {};
					if (cell.shade) cellStyles.fillColor = cell.shade;

					const images = cellImages(cell);
					const placed: { image: ImageBlock; w: number; h: number }[] = [];
					const boxWidth = Math.max(6, widthOf(cells, index) - TABLE_PAD_MM * 2);
					applyFont(doc, fonts, { ...style, sizePt: TABLE_FONT_PT });
					doc.setFontSize(TABLE_FONT_PT);
					const textHeight = content.trim() ? textLines(content, boxWidth) * lineHeightMm : 0;

					let room = imageBudget;
					for (const image of images) {
						const size = fitWithin(image.wMm, image.hMm, boxWidth, room);
						if (!size) continue;
						placed.push({ image, ...size });
						room -= size.h + 1.5;
					}
					if (placed.length) {
						const reserved =
							TABLE_PAD_MM * 2 +
							textHeight +
							placed.reduce((total, entry) => total + entry.h + 1.5, 0);
						cellStyles.minCellHeight = Math.max(1, reserved);
					}

					if (cell.colSpan > 1 || cell.rowSpan > 1 || Object.keys(cellStyles).length) {
						const def = {
							content,
							...(cell.colSpan > 1 ? { colSpan: cell.colSpan } : {}),
							...(cell.rowSpan > 1 ? { rowSpan: cell.rowSpan } : {}),
							...(Object.keys(cellStyles).length ? { styles: cellStyles } : {})
						};
						if (placed.length) imageCells.set(def, { placed, textHeight });
						return def;
					}
					return content;
				})
			);
		}

		ensureSpace(20, section);

		const head = headerRow === 0 && rows.length ? [rows[0]] : undefined;
		const body = headerRow === 0 ? rows.slice(1) : rows;

		runAutoTable({
			startY: y,
			head,
			body,
			theme: 'grid',
			margin: { top: geo.topMm, bottom: geo.bottomMm, left: geo.leftMm, right: geo.rightMm },
			columnStyles,
			styles: {
				font: fonts.familyOf(style) ?? coreFamily('Calibri'),
				fontSize: TABLE_FONT_PT,
				cellPadding: TABLE_PAD_MM,
				overflow: 'linebreak',
				textColor: [25, 31, 40],
				lineColor: [209, 214, 219],
				lineWidth: 0.1
			},
			headStyles: {
				fillColor: [242, 244, 246],
				textColor: [25, 31, 40],
				fontStyle: 'bold'
			},
			bodyStyles: {
				fontSize: TABLE_FONT_PT
			},
			didDrawCell: (data: CellHookData) => {
				// Cell content is a one-line string, so the only way to keep an
				// image inside a cell is to paint it after autoTable paints text.
				const payload = imageCells.get(data.cell.raw as object);
				if (!payload) return;
				const boxWidth = Math.max(6, data.cell.width - data.cell.padding('horizontal'));
				let top = data.cell.y + data.cell.padding('top') + payload.textHeight;
				for (const entry of payload.placed) {
					const left = data.cell.x + data.cell.padding('left') + Math.max(0, (boxWidth - entry.w) / 2);
					if (drawImage(entry.image, left, top, entry.w, entry.h)) top += entry.h + 1.5;
				}
			}
		});

		const finalY = (doc as unknown as { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY;
		y = (finalY ?? y) + 6;
	};

	/* ---------------- blocks ---------------- */

	let currentSection: Section | null = null;

	const drawBlock = (block: Block, section: Section, geo: Geometry) => {
		check();
		if (block.kind === 'pagebreak') {
			newPage(section);
			return;
		}
		if (block.kind === 'img') {
			// Shrink to the content box first: a page break cannot rescue an image
			// that is taller than the box it is being drawn into.
			const natural = fitWithin(block.wMm, block.hMm, contentWidth, Infinity);
			if (!natural) return;
			const boxHeight = bottomLimit - bodyTop;
			let size = fitWithin(natural.w, natural.h, contentWidth, boxHeight);
			if (!size) return;
			if (y + size.h > bottomLimit) {
				newPage(section);
				size = fitWithin(natural.w, natural.h, contentWidth, bottomLimit - bodyTop) ?? size;
			}
			const left = geo.leftMm + Math.max(0, (contentWidth - size.w) / 2);
			if (!drawImage(block, left, y, size.w, size.h)) return;
			y += size.h + 4;
			return;
		}
		if (block.kind === 'table') {
			drawTable(block, geo, section);
			return;
		}
		drawParagraph(block, geo.leftMm, contentWidth, geo, (s) => newPage(s));
	};

	/* ---------------- walk ---------------- */

	let done = 0;
	let total = 0;
	for (const section of model.sections) total += section.blocks.length;

	let first = true;
	for (const section of model.sections) {
		currentSection = section;
		startSection(section, first);
		first = false;
		for (const block of section.blocks) {
			drawBlock(block, section, currentPageGeom!);
			done += 1;
			ctx.onProgress(Math.min(0.99, done / Math.max(1, total)));
		}
	}

	ctx.onProgress(1);

	const notices: RenderNotice[] = [];
	if (droppedImages > 0) {
		notices.push({
			kind: 'image',
			message:
				droppedImages === 1
					? '1 image in this document could not be decoded and is missing from the PDF. Re-save it as PNG or JPEG in Word, then convert again.'
					: `${droppedImages} images in this document could not be decoded and are missing from the PDF. Re-save them as PNG or JPEG in Word, then convert again.`
		});
	}
	if (clippedRunningPart) {
		notices.push({
			kind: 'running-part',
			message:
				'Part of the header or footer did not fit the space Word reserves for it, so some of that content is not in the PDF.'
		});
	}
	return notices;
}

/* ------------------------------------------------------------------ */
/* helpers                                                             */
/* ------------------------------------------------------------------ */

function cellText(cell: { blocks: Block[] }, depth = 0): string {
	const parts: string[] = [];
	for (const block of cell.blocks) {
		if (block.kind === 'p') {
			let text = '';
			for (const atom of block.atoms) {
				if (atom.kind === 'text') text += atom.text;
				else if (atom.kind === 'tab') text += '\t';
				else if (atom.kind === 'nl') text += '\n';
				else if (atom.kind === 'field') text += '•';
			}
			parts.push(text);
			continue;
		}
		if (block.kind === 'table' && depth < 2) parts.push(nestedTableText(block, depth));
	}
	return parts.join('\n');
}

/** A nested table has no grid of its own inside a cell, so its rows become text. */
function nestedTableText(table: TableBlock, depth: number): string {
	const lines: string[] = [];
	for (const row of table.rows) {
		const cells = row
			.filter((cell) => !cell.skip)
			.map((cell) => cellText(cell, depth + 1).replace(/\s*\n\s*/g, ' ').trim())
			.filter((text) => text !== '');
		if (cells.length) lines.push(cells.join('  |  '));
	}
	return lines.join('\n');
}

function cellImages(cell: { blocks: Block[] }, depth = 0): ImageBlock[] {
	const images: ImageBlock[] = [];
	for (const block of cell.blocks) {
		if (block.kind === 'img') images.push(block);
		else if (block.kind === 'table' && depth < 2) {
			for (const row of block.rows) {
				for (const inner of row) {
					if (inner.skip) continue;
					images.push(...cellImages(inner, depth + 1));
				}
			}
		}
	}
	return images;
}

function paraDefaultStyleOfTable(table: TableBlock): RunStyle {
	for (const row of table.rows) {
		for (const cell of row) {
			for (const block of cell.blocks) {
				if (block.kind === 'p' && block.atoms.length) {
					for (const atom of block.atoms) {
						if (atom.kind === 'text') return atom.style;
					}
				}
			}
		}
	}
	return {
		family: 'Calibri',
		bold: false,
		italic: false,
		underline: false,
		strike: false,
		vert: 'base',
		sizePt: 9,
		color: [25, 31, 40]
	};
}
