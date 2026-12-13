/**
 * Page previews for a PDF, rendered one page at a time.
 *
 * Loaded from the interaction that needs it only: the PDF engine is never part of
 * the initial bundle, and no page downloads it unless the visitor asks to see a
 * page. One session keeps the parsed document and a reusable canvas, so a grid of
 * thumbnails pays for the document parse once instead of once per page.
 */
export interface PdfPagePreviewSession {
	pageCount: number;
	/** Renders one page (zero-based) to a JPEG. The caller owns the blob. */
	render(pageIndex: number, options?: RenderOptions): Promise<Blob>;
	close(): Promise<void>;
}

export interface RenderOptions {
	/** Longest edge of the drawn page, in pixels. */
	maxWidth?: number;
	/** Extra clockwise rotation on top of the page's own, in 90° steps. */
	rotation?: number;
}

function openError(error: unknown): Error {
	const name = error instanceof Error ? error.name : '';
	if (name === 'PasswordException') {
		return new Error('That PDF is password-protected. Remove the password, then open it again.');
	}
	return new Error(
		'That file could not be opened as a PDF. It may be damaged or use an unsupported feature.'
	);
}

export async function openPdfPreview(blob: Blob): Promise<PdfPagePreviewSession> {
	const pdfjs = await import('pdfjs-dist');
	const workerUrl = (await import('pdfjs-dist/build/pdf.worker.min.mjs?url')).default;
	pdfjs.GlobalWorkerOptions.workerSrc = workerUrl;

	const loadingTask = pdfjs.getDocument({
		data: new Uint8Array(await blob.arrayBuffer()),
		useSystemFonts: true
	});

	let doc;
	try {
		doc = await loadingTask.promise;
	} catch (error) {
		await loadingTask.destroy();
		throw openError(error);
	}

	let canvas: HTMLCanvasElement | null = null;
	let closed = false;

	return {
		pageCount: doc.numPages,

		// Rendering reuses one canvas, so callers must not run two renders at once.
		async render(pageIndex, options = {}) {
			const maxWidth = options.maxWidth ?? 360;
			const extra = (((options.rotation ?? 0) % 360) + 360) % 360;
			if (closed) throw new Error('The preview was closed.');
			if (pageIndex < 0 || pageIndex >= doc.numPages) {
				throw new Error('That page is not in this document.');
			}

			const page = await doc.getPage(pageIndex + 1);
			const base = page.getViewport({ scale: 1 });
			// pdf.js turns the page itself, so a sideways page fills its box instead of
			// being drawn upright and scaled down to fit a CSS rotation. The scale is set
			// from the long edge, so the box is filled whichever way the page turns.
			const longEdge = Math.max(base.width, base.height);
			const viewport = page.getViewport({
				scale: Math.min(2, Math.max(0.2, maxWidth / longEdge)),
				rotation: (base.rotation + extra) % 360
			});

			canvas ??= document.createElement('canvas');
			canvas.width = Math.ceil(viewport.width);
			canvas.height = Math.ceil(viewport.height);
			const context = canvas.getContext('2d');
			if (!context) throw new Error('Canvas is unavailable');

			await page.render({
				canvas: canvas as unknown as HTMLCanvasElement,
				canvasContext: context as unknown as CanvasRenderingContext2D,
				viewport
			}).promise;
			page.cleanup();

			const target = canvas;
			return await new Promise<Blob>((resolve, reject) => {
				target.toBlob(
					(blob) =>
						blob ? resolve(blob) : reject(new Error('The page could not be drawn as an image.')),
					'image/jpeg',
					0.82
				);
			});
		},

		async close() {
			closed = true;
			canvas = null;
			await loadingTask.destroy();
		}
	};
}

/** First page of a PDF result as a data URL, for the inline result preview. */
export async function pdfFirstPagePreview(blob: Blob, maxWidth = 360): Promise<string> {
	const session = await openPdfPreview(blob);
	try {
		const page = await session.render(0, { maxWidth });
		return await new Promise<string>((resolve, reject) => {
			const reader = new FileReader();
			reader.onload = () => resolve(String(reader.result));
			reader.onerror = () => reject(new Error('The preview could not be read back.'));
			reader.readAsDataURL(page);
		});
	} finally {
		await session.close();
	}
}
