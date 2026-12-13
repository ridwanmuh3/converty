/**
 * `libheif-js` is an Emscripten build: JS glue plus a `.wasm` module that the
 * browser instantiates under `script-src 'self' 'wasm-unsafe-eval'`. It never
 * compiles code with `new Function`, so it runs where `heic2any` could not.
 *
 * The WASM is imported as a URL rather than inlined, so the module is a separate
 * cacheable asset (~480 KB gzip, downloaded once on the first HEIC job).
 */
declare module 'libheif-js/libheif-wasm/libheif.js' {
	export interface HeifImage {
		get_width(): number;
		get_height(): number;
		display(
			target: { data: Uint8ClampedArray; width: number; height: number },
			callback: (result: { data: Uint8ClampedArray } | null) => void
		): void;
		free?(): void;
	}

	export interface HeifDecoder {
		decode(bytes: Uint8Array): HeifImage[];
	}

	export interface LibHeif {
		HeifDecoder: new () => HeifDecoder;
	}

	const createLibheif: (options?: { locateFile?: (path: string) => string }) => LibHeif;

	export default createLibheif;
}

declare module '*.wasm?url' {
	const url: string;
	export default url;
}
