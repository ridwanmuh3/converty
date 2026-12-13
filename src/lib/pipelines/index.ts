import { extensionOf, isHeicName } from '#lib/core/format';
import type { Converter } from '#lib/core/types';
import { getTool, TOOLS } from '#lib/tools';

/**
 * Slugs whose pipeline is safe to run inside the conversion worker,
 * derived dynamically from the tool manifests.
 */
export const WORKER_SLUGS = new Set(
	TOOLS.filter((tool) => tool.worker !== null).map((tool) => tool.slug)
);

export async function loadConverter(slug: string): Promise<Converter> {
	const tool = getTool(slug);
	if (!tool) throw new Error(`Unknown tool: ${slug}`);

	switch (tool.pipeline) {
		case 'image': {
			const { convertImage } = await import('./image');
			// HEIC has its own decoder, but it is the same worker: the split is by
			// file, not by thread, so a dropped .heic never needs the main thread.
			return async (file, ctx) =>
				isHeicName(file.name) ? (await import('./heic')).convertHeic(file, ctx) : convertImage(file, ctx);
		}
		case 'heic':
			return (await import('./heic')).convertHeic;
		case 'image-pdf':
			return (await import('./image-pdf')).convertImageToPdf;
		case 'pdf-to-image':
			return (await import('./pdf-to-image')).convertPdfToJpg;
		case 'video-to-audio':
			return (await import('./video-to-audio')).convertVideoToMp3;
		case 'docx-to-pdf':
			return (await import('./docx-to-pdf')).convertDocxToPdf;
		case 'xlsx-to-pdf':
			return (await import('./xlsx-to-pdf')).convertXlsxToPdf;
		case 'pdf-to-docx':
			return (await import('./pdf-to-docx')).convertPdfToDocx;
		case 'audio':
			return (await import('./audio')).convertAudio;
		case 'compress-image':
			return (await import('./compress-image')).convertCompressedImage;
		case 'merge-pdf':
			return (await import('./merge-pdf')).convertInspectPdf;
		case 'split-pdf':
			return (await import('./split-pdf')).convertSplitPdf;
		case 'annotate-pdf':
			return (await import('./annotate-pdf')).convertAnnotatePdf;
		default:
			throw new Error(`Unknown pipeline for tool: ${slug}`);
	}
}
