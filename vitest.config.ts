import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';

/**
 * Unit tests cover the pure modules: parsing, routing, layout maths and audio
 * mixing. Anything that needs a browser stays in `test/e2e.mjs`, and anything
 * that needs a rendered page stays in `test/audit.mjs`.
 *
 * `#lib/*` is a package import, which Vite resolves for the app but not from a
 * test file outside `src/`, so it is aliased here once.
 */
export default defineConfig({
	resolve: {
		alias: [
			{
				find: /^#lib\/(.*)$/,
				replacement: fileURLToPath(new URL('./src/lib/$1', import.meta.url))
			}
		]
	},
	test: {
		include: ['test/unit/**/*.test.ts'],
		environment: 'node',
		reporters: 'dot'
	}
});
