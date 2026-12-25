<script lang="ts">
	import { resolve } from '$app/paths';
	import DevWorkbench from '#lib/components/dev/DevWorkbench.svelte';
	import { getDevTool } from '#lib/dev-tools';
	import { SITE_ORIGIN } from '#lib/core/site';

	const tool = getDevTool('json-csv')!;
	const canonicalUrl = `${SITE_ORIGIN}${resolve('/')}json-csv/`;
</script>

<svelte:head>
	<title>JSON to CSV & CSV to JSON Converter — Converty</title>
	<meta
		name="description"
		content="Convert JSON arrays to RFC 4180 CSV or parse CSV into typed JSON in your browser. Supports dot-flattening and UTF-8 BOM."
	/>
	<link rel="canonical" href={canonicalUrl} />
	<meta property="og:type" content="website" />
	<meta property="og:site_name" content="Converty" />
	<meta property="og:title" content="JSON to CSV & CSV to JSON Converter — Converty" />
	<meta
		property="og:description"
		content="Convert JSON arrays to RFC 4180 CSV or parse CSV into typed JSON in your browser. Supports dot-flattening and UTF-8 BOM."
	/>
	<meta property="og:url" content={canonicalUrl} />
	<meta name="twitter:card" content="summary" />
</svelte:head>

<DevWorkbench {tool} />
