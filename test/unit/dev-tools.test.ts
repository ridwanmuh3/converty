import { describe, expect, it } from 'vitest';
import { DEV_TOOLS, validateDevManifest } from '#lib/dev-tools';
import { transformJsonCsv } from '#lib/dev-tools/transforms/csv';
import { transformJson } from '#lib/dev-tools/transforms/json';
import { transformTomlConverter } from '#lib/dev-tools/transforms/toml';
import { transformJsonYaml, transformYamlFormat } from '#lib/dev-tools/transforms/yaml';

describe('dev tool manifest invariants', () => {
	it('accepts the shipped dev manifest', () => {
		expect(() => validateDevManifest(DEV_TOOLS)).not.toThrow();
	});

	it('rejects a duplicate slug', () => {
		const broken = [DEV_TOOLS[0], { ...DEV_TOOLS[1], slug: DEV_TOOLS[0].slug }];
		expect(() => validateDevManifest(broken)).toThrow(/duplicate/i);
	});

	it('rejects a slug colliding with a core tool route', () => {
		const broken = [{ ...DEV_TOOLS[0], slug: 'pdf-editor' }];
		expect(() => validateDevManifest(broken as never)).toThrow(/collides/i);
	});
});

describe('json transform', () => {
	it('formats and sorts keys', () => {
		const result = transformJson('{"b":2,"a":{"d":4,"c":3}}', {
			indent: '2',
			sortKeys: 'asc'
		});
		expect(result.ok).toBe(true);
		expect(result.output).toBe('{\n  "a": {\n    "c": 3,\n    "d": 4\n  },\n  "b": 2\n}');
	});

	it('minifies JSON', () => {
		const result = transformJson('{\n  "a": 1,\n  "b": [2, 3]\n}', {}, 'minify');
		expect(result.ok).toBe(true);
		expect(result.output).toBe('{"a":1,"b":[2,3]}');
	});

	it('supports escape and unescape modes', () => {
		const escaped = transformJson('{"a":1}', { escapeMode: 'escape' }, 'minify');
		expect(escaped.ok).toBe(true);
		expect(escaped.output).toBe('"{\\"a\\":1}"');

		const unescaped = transformJson(escaped.output, { escapeMode: 'unescape', indent: '2' });
		expect(unescaped.ok).toBe(true);
		expect(unescaped.output).toBe('{\n  "a": 1\n}');
	});

	it('reports line and column on malformed JSON', () => {
		const result = transformJson('{\n  "a": 1,\n  "b": bad\n}', {});
		expect(result.ok).toBe(false);
		expect(result.error?.line).toBe(3);
		expect(result.error?.column).toBeGreaterThan(0);
	});
});

describe('yaml transforms', () => {
	it('preserves YAML 1.2 strings like yes/no', async () => {
		const formatted = await transformYamlFormat('answer: yes\nflag: no\n', { indent: '2' });
		expect(formatted.ok).toBe(true);

		const asJson = await transformJsonYaml('answer: yes\nflag: no\n', {
			direction: 'yaml-to-json',
			indent: '2'
		});
		expect(asJson.ok).toBe(true);
		expect(JSON.parse(asJson.output)).toEqual({ answer: 'yes', flag: 'no' });
	});

	it('reports comment drop and handles multi-doc YAML', async () => {
		const input = '# top comment\nname: one\n---\nname: two\n';
		const result = await transformJsonYaml(input, {
			direction: 'yaml-to-json',
			multiDoc: 'on'
		});
		expect(result.ok).toBe(true);
		expect(JSON.parse(result.output)).toEqual([{ name: 'one' }, { name: 'two' }]);
		expect(result.notices.some((n) => /comment/i.test(n))).toBe(true);
		expect(result.notices.some((n) => /2 YAML documents/i.test(n))).toBe(true);
	});

	it('reports line and column on invalid YAML', async () => {
		const result = await transformYamlFormat('a: 1\n  b: 2\n', {});
		expect(result.ok).toBe(false);
		expect(result.error?.line).toBeGreaterThanOrEqual(1);
		expect(result.error?.column).toBeGreaterThanOrEqual(1);
	});
});

describe('csv transforms', () => {
	it('round-trips embedded commas, quotes and newlines with dot flattening', () => {
		const source = JSON.stringify([
			{ id: 1, name: 'Ada, "Lovelace"', note: 'line1\nline2', meta: { role: 'admin' } },
			{ id: 2, name: 'Grace', note: 'ok', meta: { role: 'lead' } }
		]);
		const csv = transformJsonCsv(source, {
			direction: 'json-to-csv',
			delimiter: ',',
			header: 'on',
			flatten: 'dot',
			bom: 'on'
		});
		expect(csv.ok).toBe(true);
		expect(csv.output.startsWith('\uFEFF')).toBe(true);

		const back = transformJsonCsv(csv.output, {
			direction: 'csv-to-json',
			delimiter: ',',
			header: 'on',
			inferTypes: 'on'
		});
		expect(back.ok).toBe(true);
		expect(JSON.parse(back.output)).toEqual([
			{ id: 1, name: 'Ada, "Lovelace"', note: 'line1\nline2', 'meta.role': 'admin' },
			{ id: 2, name: 'Grace', note: 'ok', 'meta.role': 'lead' }
		]);
	});

	it('wraps a single JSON object with a notice', () => {
		const csv = transformJsonCsv('{"a":1,"b":"two"}', { direction: 'json-to-csv' });
		expect(csv.ok).toBe(true);
		expect(csv.output).toBe('a,b\n1,two');
		expect(csv.notices.some((n) => /single/i.test(n))).toBe(true);
	});
});

describe('toml transforms', () => {
	it('converts TOML to JSON and YAML', async () => {
		const input = '[app]\nname = "converty"\nport = 8080\n';
		const asJson = await transformTomlConverter(input, { from: 'toml', to: 'json', indent: '2' });
		expect(asJson.ok).toBe(true);
		expect(JSON.parse(asJson.output)).toEqual({ app: { name: 'converty', port: 8080 } });

		const asYaml = await transformTomlConverter(input, { from: 'toml', to: 'yaml', indent: '2' });
		expect(asYaml.ok).toBe(true);
		expect(asYaml.output).toContain('name: converty');
	});

	it('strips null keys when converting JSON to TOML and emits a notice', async () => {
		const result = await transformTomlConverter('{"a":1,"empty":null}', {
			from: 'json',
			to: 'toml'
		});
		expect(result.ok).toBe(true);
		expect(result.output).toContain('a = 1');
		expect(result.output).not.toContain('empty');
		expect(result.notices.some((n) => /null/i.test(n))).toBe(true);
	});

	it('rejects a bare JSON array as TOML root', async () => {
		const result = await transformTomlConverter('[1,2,3]', { from: 'json', to: 'toml' });
		expect(result.ok).toBe(false);
		expect(result.error?.message).toMatch(/table/i);
	});
});
