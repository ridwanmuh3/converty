import { isHeicName } from '#lib/core/format';
import { convertCompressedImage } from '#lib/pipelines/compress-image';
import { convertHeic } from '#lib/pipelines/heic';
import { convertImage } from '#lib/pipelines/image';
import type { Converter } from '#lib/core/types';
import { serve } from '../serve';

/**
 * One image worker, two decoders. HEIC goes through WASM (libheif), everything
 * else through the browser's own image decoder, and only the route that needs
 * libheif downloads it.
 */
const imageOrHeic: Converter = (file, ctx) =>
	isHeicName(file.name) ? convertHeic(file, ctx) : convertImage(file, ctx);

serve({
	'image-converter': imageOrHeic,
	'compress-image': convertCompressedImage,
	'heic-to-jpg': convertHeic
});
