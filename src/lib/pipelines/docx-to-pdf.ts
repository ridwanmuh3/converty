import { baseName } from '#lib/core/format';
import type { Converter } from '#lib/core/types';
import { parseDocx } from './docx/parse';
import { renderDocx, resolveGeometry } from './docx/render';

/**
 * Placeholder drawn where NUMPAGES belongs. Control characters never occur in
 * document text, so patching the token afterwards cannot touch real content.
 */
const TOTAL_PAGES_TOKEN = '\u0001\u0001';

export const convertDocxToPdf: Converter = async (file, ctx) => {
	ctx.onPhase?.('Reading document');
	const model = await parseDocx(file);
	ctx.onProgress(0.15);

	const { jsPDF } = await import('jspdf');
	const { default: autoTable } = await import('jspdf-autotable');

	const firstGeo = resolveGeometry(model.sections[0].geo, ctx.options.pageSize);
	const makeDoc = () => {
		const doc = new jsPDF({ unit: 'mm', format: [firstGeo.wMm, firstGeo.hMm], compress: true });
		doc.setProperties({
			title: baseName(file.name),
			creator: 'Converty (local, in-browser)'
		});
		return doc;
	};

	/** A string totalPages is the placeholder token, patched once the count is known. */
	const renderOptions = (totalPages: number | string | undefined) => ({
		options: { pageSize: ctx.options.pageSize, totalPages },
		onProgress: (fraction: number) => ctx.onProgress(0.15 + fraction * 0.75),
		signal: ctx.signal,
		sourceName: file.name
	});

	const hasField = (which: 'page' | 'total'): boolean =>
		model.sections.some((section) =>
			[section.header, section.footer, section.blocks].some((parts) =>
				parts.some(
					(block) =>
						block.kind === 'p' &&
						block.atoms.some((atom) => atom.kind === 'field' && atom.which === which)
				)
			)
		);

	// NUMPAGES is unknowable mid-render. jsPDF can rewrite the drawn token once
	// the last page exists, which needs no second layout; but its replacement is
	// byte-oriented and only sound while every font is a core font, so a document
	// with an embedded TTF still pays for the probe pass.
	const hasNumPages = hasField('total');
	const singlePass = hasNumPages && model.fonts.size === 0;

	const doc = makeDoc();
	const notices: string[] = [];
	const draw = async (target: typeof doc, totalPages: number | string | undefined) => {
		const rendered = await renderDocx(model, target, renderOptions(totalPages), (options) =>
			autoTable(target as never, options as never)
		);
		notices.push(...rendered.map((notice) => notice.message));
	};

	ctx.onPhase?.('Laying out pages');
	if (hasNumPages && !singlePass) {
		const probe = makeDoc();
		await renderDocx(model, probe, renderOptions(undefined), (options) =>
			autoTable(probe as never, options as never)
		);
		await draw(doc, probe.getNumberOfPages());
	} else {
		await draw(doc, singlePass ? TOTAL_PAGES_TOKEN : undefined);
		if (singlePass) doc.putTotalPages(TOTAL_PAGES_TOKEN);
	}

	ctx.onProgress(1);
	return {
		blob: doc.output('blob'),
		meta: { pages: doc.getNumberOfPages(), notices: notices.length ? notices : undefined }
	};
};
