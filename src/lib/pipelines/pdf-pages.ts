/** One slot of the output: a source page index plus a clockwise rotation. */
export interface PageEdit {
	/** Zero-based page index in the source document. */
	page: number;
	/** Clockwise rotation in degrees, a multiple of 90. */
	rotation: number;
}

async function openPdf(source: Blob, name: string) {
	const { PDFDocument } = await import('pdf-lib');
	try {
		return await PDFDocument.load(new Uint8Array(await source.arrayBuffer()));
	} catch (error) {
		const message = error instanceof Error ? error.message : '';
		if (/encrypt|password/i.test(message)) {
			throw new Error(`“${name}” is password-protected. Remove the password, then try again.`);
		}
		throw new Error(
			`“${name}” could not be opened as a PDF. It may be damaged or use an unsupported feature.`
		);
	}
}

/**
 * Writes the arrangement as a new single PDF. Pages are copied, never
 * re-rendered, so text and images survive untouched; rotation is added to each
 * page's own rotation so a page that already arrived sideways stays upright.
 */
export async function writePageArrangement(
	source: Blob,
	name: string,
	edits: PageEdit[],
	title: string
): Promise<Blob> {
	if (edits.length === 0) {
		throw new Error('Every page was removed. Keep at least one page, or reset the arrangement.');
	}

	const { PDFDocument, degrees } = await import('pdf-lib');
	const origin = await openPdf(source, name);

	const out = await PDFDocument.create();
	// copyPages duplicates a repeated index, so "duplicate page" needs no special case.
	const copied = await out.copyPages(
		origin,
		edits.map((edit) => edit.page)
	);

	copied.forEach((page, index) => {
		const extra = edits[index].rotation % 360;
		if (extra !== 0) page.setRotation(degrees((page.getRotation().angle + extra) % 360));
		out.addPage(page);
	});

	out.setCreator('Converty (local, in-browser)');
	out.setTitle(title);
	const saved = await out.save();
	const bytes = new Uint8Array(saved.length);
	bytes.set(saved);
	return new Blob([bytes], { type: 'application/pdf' });
}
