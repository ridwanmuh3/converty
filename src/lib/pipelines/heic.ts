import { isHeicName } from '#lib/core/format';
import { LIMITS, OUTPUT } from '#lib/core/limits';
import type { Converter } from '#lib/core/types';
import { createCanvas, encodeCanvas, throwIfAborted } from './image';

const MIME: Record<string, string> = { png: 'image/png', jpeg: 'image/jpeg' };

const EXT: Record<string, string> = { png: 'png', jpeg: 'jpg' };

interface Decoded {
	/** Packed RGBA, the layout libheif writes into. */
	pixels: Uint8ClampedArray<ArrayBuffer>;
	width: number;
	height: number;
}

function decodeFailure(name: string): Error {
	return new Error(
		`“${name}” could not be decoded as HEIC. The file may be damaged, or it is not a HEIC photo.`
	);
}

/**
 * libheif decodes into a caller-supplied RGBA buffer; `display` then hands that
 * buffer back through a callback. The glue and the WASM module are ~510 KB gzip
 * together and only this route pulls them in, which is why they are imported
 * here rather than at the top of the file.
 */
async function decodeHeic(file: File): Promise<Decoded> {
	let libheif: import('libheif-js/libheif-wasm/libheif.js').LibHeif;
	try {
		const [{ default: createLibheif }, { default: wasmUrl }] = await Promise.all([
			import('libheif-js/libheif-wasm/libheif.js'),
			import('libheif-js/libheif-wasm/libheif.wasm?url')
		]);
		libheif = createLibheif({ locateFile: () => wasmUrl });
	} catch {
		throw new Error(
			`“${file.name}” could not be decoded: the HEIC decoder did not load. Check the connection and try again.`
		);
	}

	const bytes = new Uint8Array(await file.arrayBuffer());
	let images: import('libheif-js/libheif-wasm/libheif.js').HeifImage[];
	try {
		images = new libheif.HeifDecoder().decode(bytes);
	} catch {
		throw decodeFailure(file.name);
	}

	const image = images[0];
	if (!image) throw decodeFailure(file.name);

	try {
		const width = image.get_width();
		const height = image.get_height();
		if (!width || !height) throw decodeFailure(file.name);

		const pixels = await new Promise<Uint8ClampedArray<ArrayBuffer>>((resolve, reject) => {
			// libheif writes RGBA into this buffer, so its size is width × height × 4.
			const target = new Uint8ClampedArray(width * height * 4);
			image.display({ data: target, width, height }, (result) => {
				if (result) resolve(result.data as Uint8ClampedArray<ArrayBuffer>);
				else reject(decodeFailure(file.name));
			});
		});

		return { pixels, width, height };
	} finally {
		// The decoded frame lives in WASM memory until the handle is released.
		image.free?.();
	}
}

/**
 * HEIC → PNG/JPEG. Decoding has to happen before anything else, so the whole
 * pipeline is one worker job: libheif on the wasm side, `createImageBitmap` for
 * the high-quality downscale, and the canvas encoder for the final write.
 */
export const convertHeic: Converter = async (file, ctx) => {
	const format = ctx.options.format === 'png' ? 'png' : 'jpeg';
	const mime = MIME[format];
	const quality = Math.min(1, Math.max(0.4, Number(ctx.options.quality ?? OUTPUT.jpegQuality)));
	const maxWidth = Number(ctx.options.maxWidth ?? 0);

	ctx.onPhase?.('Decoding HEIC');
	ctx.onProgress(0.08);
	throwIfAborted(ctx.signal);

	const source = await decodeHeic(file);
	ctx.onProgress(0.6);
	throwIfAborted(ctx.signal);

	let width = source.width;
	let height = source.height;
	if (maxWidth > 0 && width > maxWidth) {
		height = Math.round((height * maxWidth) / width);
		width = maxWidth;
	}
	if (width * height > LIMITS.maxCanvasPixels) {
		const scale = Math.sqrt(LIMITS.maxCanvasPixels / (width * height));
		width = Math.max(1, Math.floor(width * scale));
		height = Math.max(1, Math.floor(height * scale));
	}

	// One high-quality step from raw pixels, the same trick the canvas pipeline
	// uses: the decoder's own resampler is cheaper and sharper than stretching.
	let bitmap: ImageBitmap;
	try {
		bitmap = await createImageBitmap(new ImageData(source.pixels, source.width, source.height), {
			resizeWidth: width,
			resizeHeight: height,
			resizeQuality: 'high'
		});
	} catch {
		throw new Error(
			`“${file.name}” decoded, but the browser refused to render ${source.width}×${source.height} pixels.`
		);
	}

	const canvas = createCanvas(width, height);
	const context = canvas.getContext('2d') as CanvasRenderingContext2D | null;
	if (!context) {
		bitmap.close();
		throw new Error('This browser blocked canvas rendering, so images cannot be converted.');
	}

	// JPEG has no alpha: without this, transparent corners turn black.
	if (mime === 'image/jpeg') {
		context.fillStyle = '#ffffff';
		context.fillRect(0, 0, width, height);
	}
	context.imageSmoothingEnabled = true;
	context.imageSmoothingQuality = 'high';
	context.drawImage(bitmap, 0, 0, width, height);
	bitmap.close();

	ctx.onProgress(0.85);
	const blob = await encodeCanvas(canvas, mime, quality);
	ctx.onProgress(1);

	return { blob, ext: EXT[format], meta: { width, height } };
};
