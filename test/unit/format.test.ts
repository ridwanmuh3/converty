import { describe, expect, it } from 'vitest';
import {
	baseName,
	extensionOf,
	formatBytes,
	isHeicName,
	outputName,
	uniqueName
} from '#lib/core/format';

describe('extensionOf', () => {
	it('lowercases the extension', () => {
		expect(extensionOf('Photo.HEIC')).toBe('heic');
	});

	it('reads the last dot, so a dotted name keeps its suffix', () => {
		expect(extensionOf('report.final.v2.pdf')).toBe('pdf');
	});

	it('returns an empty string when there is no dot', () => {
		expect(extensionOf('README')).toBe('');
	});
});

describe('isHeicName', () => {
	it('accepts both container extensions in any case', () => {
		expect(isHeicName('IMG_0001.heic')).toBe(true);
		expect(isHeicName('IMG_0001.HEIF')).toBe(true);
	});

	it('rejects a name that only contains "heic"', () => {
		expect(isHeicName('heic-notes.txt')).toBe(false);
	});
});

describe('outputName', () => {
	it('swaps the extension', () => {
		expect(outputName('letter.docx', 'pdf')).toBe('letter.pdf');
	});

	it('falls back to a usable name when the input has no name at all', () => {
		expect(outputName('', 'pdf')).toBe('file.pdf');
	});

	it('treats a dotfile as a name, not as a bare extension', () => {
		expect(outputName('.gitignore', 'pdf')).toBe('.gitignore.pdf');
	});
});

describe('uniqueName', () => {
	it('keeps the first occurrence untouched', () => {
		const taken = new Set<string>();
		expect(uniqueName('page-1.jpg', taken)).toBe('page-1.jpg');
	});

	it('suffixes collisions before the extension', () => {
		const taken = new Set<string>();
		uniqueName('page-1.jpg', taken);
		expect(uniqueName('page-1.jpg', taken)).toBe('page-1-1.jpg');
		expect(uniqueName('page-1.jpg', taken)).toBe('page-1-2.jpg');
	});

	it('handles a name without an extension', () => {
		const taken = new Set(['LICENSE']);
		expect(uniqueName('LICENSE', taken)).toBe('LICENSE-1');
	});
});

describe('formatBytes', () => {
	it('keeps bytes exact', () => {
		expect(formatBytes(512)).toBe('512 B');
	});

	it('rounds kilobytes to whole numbers', () => {
		expect(formatBytes(2048)).toBe('2 KB');
	});

	it('keeps a decimal below ten megabytes', () => {
		expect(formatBytes(3.4 * 1024 * 1024)).toBe('3.4 MB');
	});

	it('drops the decimal at ten megabytes and above', () => {
		expect(formatBytes(24 * 1024 * 1024)).toBe('24 MB');
	});
});

describe('baseName', () => {
	it('strips the extension', () => {
		expect(baseName('a.b.pdf')).toBe('a.b');
	});
});
