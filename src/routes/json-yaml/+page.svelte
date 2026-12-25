<script lang="ts">
	import { resolve } from '$app/paths';
	import DevWorkbench from '#lib/components/dev/DevWorkbench.svelte';
	import { getDevTool } from '#lib/dev-tools';
	import { SITE_ORIGIN } from '#lib/core/site';

	const tool = getDevTool('json-yaml')!;
	const canonicalUrl = `${SITE_ORIGIN}${resolve('/')}json-yaml/`;
</script>

<svelte:head>
	<title>JSON to YAML & YAML to JSON Converter — Converty</title>
	<meta
		name="description"
		content="Convert JSON to YAML 1.2 and YAML to JSON locally in your browser. Supports multi-document YAML with no uploads."
	/>
	<link rel="canonical" href={canonicalUrl} />
	<meta property="og:type" content="website" />
	<meta property="og:site_name" content="Converty" />
	<meta property="og:title" content="JSON to YAML & YAML to JSON Converter — Converty" />
	<meta
		property="og:description"
		content="Convert JSON to YAML 1.2 and YAML to JSON locally in your browser. Supports multi-document YAML with no uploads."
	/>
	<meta property="og:url" content={canonicalUrl} />
	<meta name="twitter:card" content="summary" />
</svelte:head>

<DevWorkbench {tool} />
