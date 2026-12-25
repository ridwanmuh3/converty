import { describe, expect, it } from 'vitest';
import { runSemanticDiff } from '#lib/dev-tools/transforms/diff';
import { runRegexMatch } from '#lib/dev-tools/transforms/regex';

describe('semantic diff', () => {
	it('ignores object key order and reports added/removed/changed paths', async () => {
		const left = JSON.stringify({ b: 2, a: 1, removed: true, nested: { x: 10, y: 20 } });
		const right = JSON.stringify({ a: 1, b: 3, added: 'ok', nested: { y: 20, x: 10 } });

		const res = await runSemanticDiff(left, right, { format: 'json' });
		expect(res.ok).toBe(true);
		expect(res.summary).toEqual({ added: 1, removed: 1, changed: 1, total: 3 });
		expect(res.diffs.map((d) => `${d.kind}:${d.path}`)).toEqual([
			'added:$.added',
			'changed:$.b',
			'removed:$.removed'
		]);
	});

	it('diffs YAML ignoring key order', async () => {
		const left = 'b: 2\na: 1\n';
		const right = 'a: 1\nb: 2\n';
		const res = await runSemanticDiff(left, right, { format: 'auto' });
		expect(res.ok).toBe(true);
		expect(res.detectedFormat).toBe('yaml');
		expect(res.summary.total).toBe(0);
	});
});

describe('regex matcher', () => {
	it('finds global matches with capture groups', () => {
		const res = runRegexMatch('(\\w+)=(\\d+)', 'g', 'a=1 b=22 c=333');
		expect(res.ok).toBe(true);
		expect(res.matches).toHaveLength(3);
		expect(res.matches[1]).toMatchObject({ text: 'b=22', groups: ['b', '22'] });
	});

	it('handles invalid patterns and zero-width matches safely', () => {
		const invalid = runRegexMatch('[unclosed', 'g', 'abc');
		expect(invalid.ok).toBe(false);

		const zeroWidth = runRegexMatch('a*', 'g', 'ab');
		expect(zeroWidth.ok).toBe(true);
		expect(zeroWidth.matches.length).toBeGreaterThan(0);
	});
});
