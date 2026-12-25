<script lang="ts">
	import { resolve } from '$app/paths';
	import DevWorkbench from '#lib/components/dev/DevWorkbench.svelte';
	import { getDevTool } from '#lib/dev-tools';
	import { SITE_ORIGIN } from '#lib/core/site';

	const tool = getDevTool('toml-converter')!;
	const canonicalUrl = `${SITE_ORIGIN}${resolve('/')}toml-converter/`;
</script>

<svelte:head>
	<title>TOML to JSON & YAML Converter — Converty</title>
	<meta
		name="description"
		content="Convert TOML 1.0 configs to and from JSON or YAML locally in your browser. Nothing is uploaded and null drops are reported."
	/>
	<link rel="canonical" href={canonicalUrl} />
	<meta property="og:type" content="website" />
	<meta property="og:site_name" content="Converty" />
	<meta property="og:title" content="TOML to JSON & YAML Converter — Converty" />
	<meta
		property="og:description"
		content="Convert TOML 1.0 configs to and from JSON or YAML locally in your browser. Nothing is uploaded and null drops are reported."
	/>
	<meta property="og:url" content={canonicalUrl} />
	<meta name="twitter:card" content="summary" />
</svelte:head>

<DevWorkbench {tool} />
