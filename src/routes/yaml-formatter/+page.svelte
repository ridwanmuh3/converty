<script lang="ts">
	import { resolve } from '$app/paths';
	import DevWorkbench from '#lib/components/dev/DevWorkbench.svelte';
	import { getDevTool } from '#lib/dev-tools';
	import { SITE_ORIGIN } from '#lib/core/site';

	const tool = getDevTool('yaml-formatter')!;
	const canonicalUrl = `${SITE_ORIGIN}${resolve('/')}yaml-formatter/`;
</script>

<svelte:head>
	<title>YAML Formatter & Validator — Converty</title>
	<meta
		name="description"
		content="Format and validate YAML 1.2 configs locally in your browser with exact line and column errors. Nothing is uploaded."
	/>
	<link rel="canonical" href={canonicalUrl} />
	<meta property="og:type" content="website" />
	<meta property="og:site_name" content="Converty" />
	<meta property="og:title" content="YAML Formatter & Validator — Converty" />
	<meta
		property="og:description"
		content="Format and validate YAML 1.2 configs locally in your browser with exact line and column errors. Nothing is uploaded."
	/>
	<meta property="og:url" content={canonicalUrl} />
	<meta name="twitter:card" content="summary" />
</svelte:head>

<DevWorkbench {tool} />
