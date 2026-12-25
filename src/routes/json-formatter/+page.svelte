<script lang="ts">
	import { resolve } from '$app/paths';
	import DevWorkbench from '#lib/components/dev/DevWorkbench.svelte';
	import { getDevTool } from '#lib/dev-tools';
	import { SITE_ORIGIN } from '#lib/core/site';

	const tool = getDevTool('json-formatter')!;
	const canonicalUrl = `${SITE_ORIGIN}${resolve('/')}json-formatter/`;
</script>

<svelte:head>
	<title>JSON Formatter & Validator — Converty</title>
	<meta
		name="description"
		content="Format, minify, sort keys and validate JSON locally in your browser with line and column errors. Nothing is uploaded."
	/>
	<link rel="canonical" href={canonicalUrl} />
	<meta property="og:type" content="website" />
	<meta property="og:site_name" content="Converty" />
	<meta property="og:title" content="JSON Formatter & Validator — Converty" />
	<meta
		property="og:description"
		content="Format, minify, sort keys and validate JSON locally in your browser with line and column errors. Nothing is uploaded."
	/>
	<meta property="og:url" content={canonicalUrl} />
	<meta name="twitter:card" content="summary" />
</svelte:head>

<DevWorkbench {tool} />
