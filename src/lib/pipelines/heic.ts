import { LIMITS, OUTPUT } from '#lib/core/limits';
import type { Converter } from '#lib/core/types';

const MIME: Record<string, string> = { png: 'image/png', jpeg: 'image/jpeg' };

const EXT: Record<string, string> = { png: 'png', jpeg: 'jpg' };

const LABEL: Record<string, string> = { png: 'PNG', jpeg: 'JPEG' };

const TIMEOUT_MS = 30_000;

function decodeFailure(name: string): string {
	return `“${name}” could not be decoded as HEIC. The file may be damaged, or it is not a HEIC photo.`;
}

/**
 * heic2any's Emscripten glue builds its dispatch functions with `new Function`.
 * Under a Content-Security-Policy that does not allow 'unsafe-eval' the browser
 * blocks that, and the library's promise never settles — the job would sit at
 * "Converting" forever with no reason shown.
 *
 * Reading the policy is deliberate: actually attempting `new Function` would
 * emit a CSP violation report even when the throw is caught, which pollutes the
 * console the test suite asserts is clean. The meta tag is what this app ships.
 */
function evalAllowed(): boolean {
	if (typeof document === 'undefined') return true;
	const meta = document.querySelector('meta[http-equiv="content-security-policy"]');
	const policy = meta?.getAttribute('content');
	if (!policy) return true;
	const scriptSrc = policy.match(/script-src([^;]*)/)?.[1] ?? '';
	return scriptSrc.includes("'unsafe-eval'");
}


/**
 * HEIC is decoded with heic2any, which needs a DOM canvas. The client keeps
 * HEIC on the main thread, so this module is never bundled into the worker.
 */
export const convertHeic: Converter = async (file, ctx) => {
	const format = ctx.options.format === 'png' ? 'png' : 'jpeg';
	const mime = MIME[format];
	const quality = Math.min(1, Math.max(0.4, Number(ctx.options.quality ?? OUTPUT.jpegQuality)));
	const maxWidth = Number(ctx.options.maxWidth ?? 0);

	ctx.onProgress(0.1);
	if (!evalAllowed()) {
		throw new Error(
			`“${file.name}” cannot be decoded: this page's security policy blocks the JavaScript the HEIC decoder needs. Convert the photo to JPEG on a phone or in an image viewer, then drop the JPEG here.`
		);
	}
	const heic2any = (await import('heic2any')).default;
	let source: Blob;
	try {
		// Decode straight into the target format: a full-size lossless hop is
		// wasted work when the output is JPEG. It has to be written losslessly
		// though, because the one lossy encode belongs to the final canvas.
		const converted = await heic2any({ blob: file, toType: mime, quality: 1 });
		source = (Array.isArray(converted) ? converted[0] : converted) as Blob;
		if (!source || source.size === 0) throw new Error('empty');
	} catch {
		throw new Error(decodeFailure(file.name));
	}

	ctx.onProgress(0.55);
	const decoded = await createImageBitmap(source);
	let width = decoded.width;
	let height = decoded.height;
	if (maxWidth > 0 && width > maxWidth) {
		height = Math.round((height * maxWidth) / width);
		width = maxWidth;
	}
	if (width * height > LIMITS.maxCanvasPixels) {
		const scale = Math.sqrt(LIMITS.maxCanvasPixels / (width * height));
		width = Math.max(1, Math.floor(width * scale));
		height = Math.max(1, Math.floor(height * scale));
	}

	// Let the decoder do the downscale: createImageBitmap's resize is both
	// sharper and cheaper than stretching pixels through a canvas.
	let renderSource = decoded;
	if (width !== decoded.width || height !== decoded.height) {
		try {
			renderSource = await createImageBitmap(decoded, {
				resizeWidth: width,
				resizeHeight: height,
				resizeQuality: 'high'
			});
			decoded.close();
		} catch {
			renderSource = decoded;
		}
	}

	const canvas = document.createElement('canvas');
	canvas.width = width;
	canvas.height = height;
	const context = canvas.getContext('2d');
	if (!context) {
		// Release the decoded bitmaps before bailing out; otherwise a blocked canvas
		// leaves the full-size photo pinned for the life of the tab.
		renderSource.close();
		throw new Error('This browser blocked canvas rendering, so HEIC photos cannot be converted.');
	}

	if (format === 'jpeg') {
		context.fillStyle = '#ffffff';
		context.fillRect(0, 0, width, height);
	}
	context.imageSmoothingEnabled = true;
	context.imageSmoothingQuality = 'high';
	context.drawImage(renderSource, 0, 0, width, height);
	renderSource.close();

	const blob = await new Promise<Blob>((resolve, reject) => {
		canvas.toBlob(
			(result) => {
				if (!result) {
					reject(new Error('The browser could not encode the photo.'));
					return;
				}
				if (result.type !== mime) {
					reject(
						new Error(
							`This browser cannot write ${LABEL[format]} photos. Choose ${format === 'png' ? 'JPEG' : 'PNG'} instead.`
						)
					);
					return;
				}
				resolve(result);
			},
			mime,
			format === 'jpeg' ? quality : undefined
		);
	});

	ctx.onProgress(1);
	return { blob, ext: EXT[format], meta: { width, height } };
};
