<script lang="ts">
	import { resolve } from '$app/paths';
	import DevWorkbench from '#lib/components/dev/DevWorkbench.svelte';
	import { getDevTool } from '#lib/dev-tools';
	import { SITE_ORIGIN } from '#lib/core/site';

	const tool = getDevTool('json-to-ts')!;
	const canonicalUrl = `${SITE_ORIGIN}${resolve('/')}json-to-ts/`;
</script>

<svelte:head>
	<title>JSON to TypeScript & JSON Schema — Converty</title>
	<meta
		name="description"
		content="Generate TypeScript interfaces or JSON Schema (draft 2020-12) from JSON payloads locally in your browser. Nothing is uploaded."
	/>
	<link rel="canonical" href={canonicalUrl} />
	<meta property="og:type" content="website" />
	<meta property="og:site_name" content="Converty" />
	<meta property="og:title" content="JSON to TypeScript & JSON Schema — Converty" />
	<meta
		property="og:description"
		content="Generate TypeScript interfaces or JSON Schema (draft 2020-12) from JSON payloads locally in your browser. Nothing is uploaded."
	/>
	<meta property="og:url" content={canonicalUrl} />
	<meta name="twitter:card" content="summary" />
</svelte:head>

<DevWorkbench {tool} />
