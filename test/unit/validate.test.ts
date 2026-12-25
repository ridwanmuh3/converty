import { describe, expect, it } from 'vitest';
import { LIMITS } from '#lib/core/limits';
import { detectKind, validateForTool } from '#lib/core/validate';
import { getTool } from '#lib/tools';

const bytes = (...values: number[]) => new Uint8Array(values);

const file = (name: string, data: Uint8Array<ArrayBuffer>) =>
	new File([data], name, { type: 'application/octet-stream' });

const PNG = bytes(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0);
const JPEG = bytes(0xff, 0xd8, 0xff, 0xe0, 0, 0, 0, 0);
const PDF = bytes(0x25, 0x50, 0x44, 0x46, 0x2d, 0x31, 0x2e, 0x37, 0x0a);
const ZIP = bytes(0x50, 0x4b, 0x03, 0x04, 0x14, 0x00, 0x06, 0x00);
const OLE = bytes(0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1);
const GIF = bytes(0x47, 0x49, 0x46, 0x38, 0x39, 0x61, 0, 0);
const BMP = bytes(0x42, 0x4d, 0x00, 0x00, 0, 0, 0, 0);
const WAV = bytes(0x52, 0x49, 0x46, 0x46, 0, 0, 0, 0, 0x57, 0x41, 0x56, 0x45);
const WEBP = bytes(0x52, 0x49, 0x46, 0x46, 0, 0, 0, 0, 0x57, 0x45, 0x42, 0x50);
const MP3 = bytes(0x49, 0x44, 0x33, 0x04, 0x00, 0, 0, 0);

/** ISO-BMFF: 4-byte size, "ftyp", then the brand at offset 8. */
const brand = (name: string) => {
	const data = new Uint8Array(16);
	data.set([0, 0, 0, 0x18], 0);
	data.set([0x66, 0x74, 0x79, 0x70], 4); // ftyp
	data.set(
		[...name].map((char) => char.charCodeAt(0)),
		8
	);
	return data;
};

describe('detectKind', () => {
	it('prefers the signature over a misleading extension', async () => {
		expect(await detectKind(file('photo.png', JPEG))).toBe('jpeg');
	});

	it('recognises each image signature', async () => {
		expect(await detectKind(file('a.png', PNG))).toBe('png');
		expect(await detectKind(file('a.gif', GIF))).toBe('gif');
		expect(await detectKind(file('a.bmp', BMP))).toBe('bmp');
		expect(await detectKind(file('a.webp', WEBP))).toBe('webp');
	});

	it('recognises the containers that carry documents', async () => {
		expect(await detectKind(file('a.pdf', PDF))).toBe('pdf');
		expect(await detectKind(file('a.docx', ZIP))).toBe('zip');
		expect(await detectKind(file('a.doc', OLE))).toBe('ole');
	});

	it('separates audio from image RIFF files', async () => {
		expect(await detectKind(file('a.wav', WAV))).toBe('wav');
		expect(await detectKind(file('a.mp3', MP3))).toBe('mp3');
	});

	it('reads the ISO-BMFF brand instead of the extension', async () => {
		expect(await detectKind(file('a.jpg', brand('heic')))).toBe('heic');
		expect(await detectKind(file('a.heic', brand('mif1')))).toBe('heic');
		expect(await detectKind(file('a.avif', brand('avif')))).toBe('avif');
		expect(await detectKind(file('a.bin', brand('isom')))).toBe('mp4');
	});

	it('does not mistake a short file for a container it cannot be', async () => {
		expect(await detectKind(file('tiny.bin', bytes(0x25)))).toBe('unknown');
	});

	it('trusts the csv extension only for text', async () => {
		const text = new TextEncoder().encode('a,b\n1,2\n');
		expect(await detectKind(file('data.csv', text))).toBe('csv');

		const binary = bytes(0, 1, 2, 3, 0);
		expect(await detectKind(file('data.csv', binary))).toBe('unknown');
	});

	it('trusts json, yaml and toml extensions only for plain text', async () => {
		const enc = new TextEncoder();
		expect(await detectKind(file('cfg.json', enc.encode('{"a":1}')))).toBe('json');
		expect(await detectKind(file('cfg.yaml', enc.encode('a: 1\n')))).toBe('yaml');
		expect(await detectKind(file('cfg.yml', enc.encode('a: 1\n')))).toBe('yaml');
		expect(await detectKind(file('cfg.toml', enc.encode('a = 1\n')))).toBe('toml');

		const binary = bytes(0, 1, 2, 3, 0);
		expect(await detectKind(file('cfg.json', binary))).toBe('unknown');
		expect(await detectKind(file('cfg.yaml', binary))).toBe('unknown');
		expect(await detectKind(file('cfg.toml', binary))).toBe('unknown');
	});
});

describe('validateForTool', () => {
	const pdfToWord = getTool('pdf-to-word')!;

	it('accepts a file that matches the tool', async () => {
		expect(await validateForTool(file('report.pdf', PDF), pdfToWord)).toBeNull();
	});

	it('rejects an empty file before anything else', async () => {
		const reason = await validateForTool(file('report.pdf', new Uint8Array()), pdfToWord);
		expect(reason).toContain('empty');
	});

	it('names the limit when a file is too large', async () => {
		const big = new File([new Uint8Array(1024)], 'big.pdf');
		Object.defineProperty(big, 'size', { value: LIMITS.maxFileBytes + 1 });
		const reason = await validateForTool(big, pdfToWord);
		expect(reason).toContain(`${LIMITS.maxFileBytes / 1024 / 1024} MB`);
	});

	it('explains a legacy .doc instead of guessing', async () => {
		const reason = await validateForTool(file('old.doc', OLE), getTool('word-to-pdf')!);
		expect(reason).toMatch(/save as \.docx/i);
	});

	it('rejects a file of the wrong kind', async () => {
		const reason = await validateForTool(file('photo.jpg', JPEG), pdfToWord);
		expect(reason).toContain('.pdf');
	});

	it('rejects a HEIC file for a tool that does not accept it', async () => {
		const reason = await validateForTool(file('IMG.heic', brand('heic')), pdfToWord);
		expect(reason).not.toBeNull();
	});
});
