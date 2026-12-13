import js from '@eslint/js';
import svelte from 'eslint-plugin-svelte';
import globals from 'globals';
import tseslint from 'typescript-eslint';

/**
 * Lint is deliberately narrow: it catches mistakes TypeScript and Svelte's own
 * checks cannot see (an unused import, a dead assignment, an empty catch)
 * without re-litigating style, which Prettier owns.
 *
 * Three Svelte rules are off on purpose. `require-each-key` and
 * `prefer-svelte-reactivity` would each require behaviour changes across the
 * app (keyed lists, SvelteMap/SvelteSet in the queue) and belong in their own
 * change, not a lint baseline; `no-navigation-without-resolve` fights the
 * static adapter, which builds every href from `paths.base` already.
 */
export default tseslint.config(
	{
		ignores: ['.svelte-kit/', 'build/', 'node_modules/', 'test/out/', 'test/fixtures/']
	},
	js.configs.recommended,
	...tseslint.configs.recommended,
	...svelte.configs.recommended,
	{
		languageOptions: {
			globals: { ...globals.browser, ...globals.node }
		},
		rules: {
			// The pipelines rely on non-null assertions for canvas contexts they
			// have already guarded; the check that matters is at runtime.
			'@typescript-eslint/no-non-null-assertion': 'off',
			'@typescript-eslint/no-explicit-any': 'warn',
			// Every thrown error here is user-facing copy; attaching the original
			// `cause` would surface pdf-lib's internals instead of the message.
			'preserve-caught-error': 'off',
			'svelte/require-each-key': 'off',
			'svelte/no-navigation-without-resolve': 'off',
			'svelte/prefer-svelte-reactivity': 'off'
		}
	},
	{
		files: ['**/*.svelte', '**/*.svelte.ts', '**/*.svelte.js'],
		languageOptions: {
			parserOptions: {
				extraFileExtensions: ['.svelte'],
				parser: tseslint.parser
			}
		}
	},
	{
		files: ['static/*.js'],
		languageOptions: {
			// The service worker is a template: build-sw.mjs replaces these two
			// placeholders after `vite build`.
			globals: { __SHELL__: 'readonly', __VERSION__: 'readonly' }
		}
	},
	{
		files: ['test/**/*.mjs', 'scripts/**/*.mjs'],
		languageOptions: { globals: { ...globals.node } },
		rules: { 'no-console': 'off' }
	}
);
