import { describe, expect, it } from 'vitest';
import { transformBase64 } from '#lib/dev-tools/transforms/base64';
import { transformHashGenerator } from '#lib/dev-tools/transforms/hash';
import { transformJsonToTs } from '#lib/dev-tools/transforms/json-to-ts';
import { transformJwtDecoder } from '#lib/dev-tools/transforms/jwt';
import { transformUrlParser } from '#lib/dev-tools/transforms/url';
import { transformUuidGenerator } from '#lib/dev-tools/transforms/uuid';

describe('base64 transform', () => {
	it('round-trips UTF-8 text including emoji', () => {
		const original = 'Halo dunia! 🔐';
		const encoded = transformBase64(original, { direction: 'encode' });
		expect(encoded.ok).toBe(true);

		const decoded = transformBase64(encoded.output, { direction: 'decode' });
		expect(decoded.ok).toBe(true);
		expect(decoded.output).toBe(original);
	});

	it('supports URL-safe alphabet and data URLs', () => {
		const encoded = transformBase64('a?b>c~d', { direction: 'encode', urlSafe: 'on' });
		expect(encoded.ok).toBe(true);
		expect(encoded.output).not.toMatch(/[+/=]/);

		const dataUrl = transformBase64('hi', { direction: 'encode', dataUrl: 'on' });
		expect(dataUrl.output).toBe('data:text/plain;base64,aGk=');

		const back = transformBase64(dataUrl.output, { direction: 'decode' });
		expect(back.ok).toBe(true);
		expect(back.output).toBe('hi');
	});
});

describe('url parser transform', () => {
	it('parses URLs with repeated query parameters', () => {
		const res = transformUrlParser('https://example.com/s?tag=a&tag=b&page=2#top', {
			mode: 'parse'
		});
		expect(res.ok).toBe(true);
		const data = JSON.parse(res.output);
		expect(data.pathname).toBe('/s');
		expect(data.params).toEqual({ tag: ['a', 'b'], page: '2' });
	});

	it('builds query strings from JSON and handles encode/decode', () => {
		const built = transformUrlParser('{"q":"hello world","tag":["x","y"]}', { mode: 'build' });
		expect(built.ok).toBe(true);
		expect(built.output).toBe('q=hello+world&tag=x&tag=y');

		const enc = transformUrlParser('a b&c=1', { mode: 'encode' });
		expect(enc.output).toBe('a%20b%26c%3D1');
		const dec = transformUrlParser(enc.output, { mode: 'decode' });
		expect(dec.output).toBe('a b&c=1');
	});
});

describe('jwt decoder transform', () => {
	it('decodes header, payload and timestamps with unverified notice', () => {
		const token =
			'Bearer eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJzdWIiOiIxMjM0NTY3ODkwIiwibmFtZSI6IkFkYSIsImlhdCI6MTczNTExMjQwMCwiZXhwIjoxOTAwMDAwMDAwfQ.sig';
		const res = transformJwtDecoder(token, { indent: '2' });
		expect(res.ok).toBe(true);
		const parsed = JSON.parse(res.output);
		expect(parsed.header).toEqual({ alg: 'HS256', typ: 'JWT' });
		expect(parsed.payload.name).toBe('Ada');
		expect(parsed.timestamps.iat).toBe('2024-12-25T07:40:00.000Z');
		expect(res.notices.some((n) => /NOT verified/i.test(n))).toBe(true);
	});

	it('rejects tokens that do not have 3 segments', () => {
		const res = transformJwtDecoder('abc.def', {});
		expect(res.ok).toBe(false);
		expect(res.error?.message).toMatch(/3 dot-separated/i);
	});
});

describe('hash and hmac transform', () => {
	it('computes known SHA-256 digest', async () => {
		const res = await transformHashGenerator('abc', {
			algorithm: 'SHA-256',
			mode: 'digest',
			encoding: 'hex'
		});
		expect(res.ok).toBe(true);
		expect(res.output).toBe('ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad');
	});

	it('computes HMAC-SHA256 using line 1 as key', async () => {
		const res = await transformHashGenerator('secret\nhello', {
			algorithm: 'SHA-256',
			mode: 'hmac',
			encoding: 'hex'
		});
		expect(res.ok).toBe(true);
		expect(res.output).toMatch(/^[0-9a-f]{64}$/);
	});
});

describe('uuid and ulid generator', () => {
	it('generates valid UUID v4, v7 and ULID batches', () => {
		const v4 = transformUuidGenerator('3', { type: 'v4' });
		expect(v4.ok).toBe(true);
		const v4Lines = v4.output.split('\n');
		expect(v4Lines).toHaveLength(3);
		for (const id of v4Lines) {
			expect(id).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
		}

		const v7 = transformUuidGenerator('2', { type: 'v7' });
		for (const id of v7.output.split('\n')) {
			expect(id).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
		}

		const ulid = transformUuidGenerator('2', { type: 'ulid', case: 'upper' });
		for (const id of ulid.output.split('\n')) {
			expect(id).toMatch(/^[0-9A-HJKMNP-TV-Z]{26}$/);
		}
	});
});

describe('json to typescript and schema transform', () => {
	it('generates exported TypeScript interfaces with optional nulls', () => {
		const res = transformJsonToTs('{"id":1,"meta":{"note":null},"tags":["a","b"]}', {
			format: 'ts',
			exportAll: 'on',
			optionalNulls: 'on'
		});
		expect(res.ok).toBe(true);
		expect(res.output).toContain('export interface Root');
		expect(res.output).toContain('export interface RootMeta');
		expect(res.output).toContain('note?: null | undefined;');
		expect(res.output).toContain('tags: string[];');
	});

	it('generates JSON Schema draft 2020-12', () => {
		const res = transformJsonToTs('{"count":3,"label":"ok","empty":null}', { format: 'schema' });
		expect(res.ok).toBe(true);
		const schema = JSON.parse(res.output);
		expect(schema.$schema).toContain('2020-12');
		expect(schema.properties.count.type).toBe('integer');
		expect(schema.required).toEqual(['count', 'label']);
	});
});
