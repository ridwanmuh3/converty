import { LIMITS } from '#lib/core/limits';
import type { Converter } from '#lib/core/types';
import type { PDFFont, PDFPage, RGB } from 'pdf-lib';
import { openPdf, parseRanges } from './split-pdf';

type Mode = 'watermark' | 'page-numbers' | 'header-footer';

/** Annotation text sits a quarter of an inch inside the page edge. */
const EDGE = 18;
const LABEL_SIZE = 11;
const COLUMNS = ['left', 'center', 'right'] as const;
const ROWS = ['top', 'bottom'] as const;
const WATERMARK_ROTATIONS = [0, 45, 90];

interface RunSpec {
	font: PDFFont;
	size: number;
	anchor: string;
	/** Horizontal budget for the run; header/footer columns pass one so they cannot overlap. */
	maxWidth?: number;
	angle?: number;
	opacity?: number;
	color?: RGB;
}

function numeric(value: string | undefined, fallback: number): number {
	const parsed = Number(value);
	return Number.isFinite(parsed) ? parsed : fallback;
}

function clamp(value: number, min: number, max: number): number {
	return Math.min(max, Math.max(min, value));
}

/** "All pages" (or an empty field) means every page; anything else is a range. */
function targetPages(input: string | undefined, totalPages: number): number[] {
	const cleaned = (input ?? '').trim();
	if (!cleaned || /^all\b/i.test(cleaned)) {
		return Array.from({ length: totalPages }, (_, index) => index);
	}

	const selected = new Set<number>();
	for (const spec of parseRanges(cleaned, totalPages)) {
		for (const page of spec.pages) selected.add(page);
	}
	return [...selected].sort((a, b) => a - b);
}

/** Splits an anchor into grid coordinates; an unrecognised value lands in the centre. */
function anchorParts(anchor: string): { row: string; column: string } {
	const [first, second] = anchor.split('-');
	if (second) return { row: first, column: second };
	return first === 'center'
		? { row: 'middle', column: 'center' }
		: { row: 'middle', column: first };
}

/**
 * Places one run inside the margin box and shrinks it until it fits.
 *
 * Text is drawn from its baseline and rotates about that origin, so the anchor
 * maths uses the rotated bounding box; anchoring by the unrotated width would
 * push a 90° run past the page edge.
 */
function placeRun(
	text: string,
	spec: RunSpec,
	pageWidth: number,
	pageHeight: number
): { x: number; y: number; size: number } {
	const angle = spec.angle ?? 0;
	const radians = (angle * Math.PI) / 180;
	const cos = Math.cos(radians);
	const sin = Math.sin(radians);
	const widthAtOne = spec.font.widthOfTextAtSize(text, 1) || 1;
	const heightAtOne = spec.font.heightAtSize(1, { descender: false }) || 1;
	const boxWidthAtOne = widthAtOne * Math.abs(cos) + heightAtOne * Math.abs(sin);
	const boxHeightAtOne = widthAtOne * Math.abs(sin) + heightAtOne * Math.abs(cos);

	const usableWidth = Math.max(1, pageWidth - EDGE * 2);
	const usableHeight = Math.max(1, pageHeight - EDGE * 2);
	const size = Math.min(
		spec.size,
		Math.max(1, spec.maxWidth ?? usableWidth) / widthAtOne,
		usableWidth / boxWidthAtOne,
		usableHeight / boxHeightAtOne
	);

	const runWidth = spec.font.widthOfTextAtSize(text, size);
	const runHeight = spec.font.heightAtSize(size, { descender: false });
	const boxWidth = runWidth * Math.abs(cos) + runHeight * Math.abs(sin);
	const boxHeight = runWidth * Math.abs(sin) + runHeight * Math.abs(cos);
	const { row, column } = anchorParts(spec.anchor);

	const boxCentreX =
		column === 'left'
			? EDGE + boxWidth / 2
			: column === 'right'
				? pageWidth - EDGE - boxWidth / 2
				: pageWidth / 2;
	const boxCentreY =
		row === 'top'
			? pageHeight - EDGE - boxHeight / 2
			: row === 'bottom'
				? EDGE + boxHeight / 2
				: pageHeight / 2;

	return {
		x: boxCentreX - (runWidth / 2) * cos + (runHeight / 2) * sin,
		y: boxCentreY - (runWidth / 2) * sin - (runHeight / 2) * cos,
		size
	};
}

/** One converter for the three annotate tools; `mode` selects the stamp. */
export const convertAnnotatePdf: Converter = async (file, ctx) => {
	const requested = ctx.options.mode;
	const mode: Mode =
		requested === 'page-numbers' || requested === 'header-footer' ? requested : 'watermark';

	ctx.onPhase?.('Reading PDF');
	const source = await openPdf(file);
	const totalPages = source.getPageCount();
	if (totalPages > LIMITS.maxPdfPages) {
		throw new Error(
			`“${file.name}” has ${totalPages} pages. The limit is ${LIMITS.maxPdfPages} pages per PDF.`
		);
	}

	const { degrees, rgb, StandardFonts } = await import('pdf-lib');
	const font = await source.embedFont(
		mode === 'watermark' ? StandardFonts.HelveticaBold : StandardFonts.Helvetica
	);

	const draw = (page: PDFPage, text: string, spec: RunSpec): void => {
		const { width, height } = page.getSize();
		try {
			// Measuring encodes the text too, so an unsupported character throws here
			// as well as on drawText; both must reach the same message.
			const run = placeRun(text, spec, width, height);
			page.drawText(text, {
				x: run.x,
				y: run.y,
				size: run.size,
				font: spec.font,
				color: spec.color,
				opacity: spec.opacity,
				rotate: degrees(spec.angle ?? 0)
			});
		} catch {
			throw new Error(
				'That text holds characters the standard PDF fonts cannot draw. Use Latin letters, digits and common punctuation.'
			);
		}
	};

	const watermarkText = (ctx.options.text ?? '').trim();
	const requestedRotation = numeric(ctx.options.rotation, 45);
	const watermarkAngle = WATERMARK_ROTATIONS.includes(requestedRotation) ? requestedRotation : 45;
	const watermarkOpacity = clamp(numeric(ctx.options.opacity, 0.2), 0.05, 1);
	const watermarkSize = clamp(numeric(ctx.options.fontSize, 36), 8, 200);
	const watermarkAnchor = ctx.options.position ?? 'middle-center';

	const startAt = Math.max(0, Math.trunc(numeric(ctx.options.startAt, 1)));
	const numberFormat =
		ctx.options.format === 'plain' || ctx.options.format === 'page' ? ctx.options.format : 'slash';
	const numberAnchor = ctx.options.position ?? 'bottom-center';
	const skipFirst = ctx.options.skipFirst === 'yes';
	// `startAt` belongs to the first page that actually gets a number, so skipping
	// the cover shifts the whole count down by one instead of leaving a gap.
	const firstNumbered = skipFirst ? 1 : 0;
	const lastNumber = startAt + Math.max(0, totalPages - 1 - firstNumbered);

	const placement = ctx.options.placement;
	const stampRows =
		placement === 'footer'
			? (['bottom'] as const)
			: placement === 'both'
				? ROWS
				: (['top'] as const);
	const slots = COLUMNS.map((column) => ({
		column,
		text: (ctx.options[column] ?? '').trim()
	})).filter((slot) => slot.text.length > 0);

	if (mode === 'watermark' && !watermarkText) {
		throw new Error('Enter the text to stamp on the pages.');
	}
	if (mode === 'header-footer' && slots.length === 0) {
		throw new Error('Enter text in the left, centre or right field first.');
	}

	const pages = new Set(
		mode === 'page-numbers'
			? targetPages('all', totalPages)
			: targetPages(ctx.options.range, totalPages)
	);

	for (let index = 0; index < totalPages; index += 1) {
		if (ctx.signal.aborted) throw new DOMException('Aborted', 'AbortError');
		if (!pages.has(index)) continue;
		if (mode === 'page-numbers' && skipFirst && index === 0) continue;

		const page = source.getPage(index);
		const { width } = page.getSize();

		if (mode === 'watermark') {
			draw(page, watermarkText, {
				font,
				size: watermarkSize,
				anchor: watermarkAnchor,
				angle: watermarkAngle,
				opacity: watermarkOpacity,
				color: rgb(0.45, 0.45, 0.45)
			});
		} else if (mode === 'page-numbers') {
			const number = startAt + index - firstNumbered;
			const label =
				numberFormat === 'plain'
					? String(number)
					: numberFormat === 'page'
						? `Page ${number} of ${lastNumber}`
						: `${number} / ${lastNumber}`;
			draw(page, label, {
				font,
				size: LABEL_SIZE,
				anchor: numberAnchor,
				color: rgb(0.1, 0.1, 0.1)
			});
		} else {
			// One third of the margin box per slot, so a long centre line shrinks
			// instead of running into the left and right ones.
			const slotWidth = (width - EDGE * 2) / 3;
			for (const slot of slots) {
				for (const row of stampRows) {
					draw(page, slot.text, {
						font,
						size: LABEL_SIZE,
						anchor: `${row}-${slot.column}`,
						maxWidth: slotWidth,
						color: rgb(0.1, 0.1, 0.1)
					});
				}
			}
		}

		ctx.onPhase?.(`Marking page ${index + 1}`);
		ctx.onProgress(0.1 + ((index + 1) / totalPages) * 0.85);
		if (index % 25 === 24) await new Promise((resolve) => setTimeout(resolve, 0));
	}

	source.setCreator('Converty (local, in-browser)');
	const saved = await source.save();
	const bytes = new Uint8Array(saved.length);
	bytes.set(saved);
	ctx.onProgress(1);
	return {
		blob: new Blob([bytes], { type: 'application/pdf' }),
		ext: 'pdf',
		meta: { pages: totalPages }
	};
};
