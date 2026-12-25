<script lang="ts">
	import { resolve } from '$app/paths';
	import DevWorkbench from '#lib/components/dev/DevWorkbench.svelte';
	import { getDevTool } from '#lib/dev-tools';
	import { SITE_ORIGIN } from '#lib/core/site';

	const tool = getDevTool('uuid-generator')!;
	const canonicalUrl = `${SITE_ORIGIN}${resolve('/')}uuid-generator/`;
</script>

<svelte:head>
	<title>UUID v4, v7 & ULID Generator — Converty</title>
	<meta
		name="description"
		content="Generate bulk UUID v4, timestamp-ordered UUID v7 and ULID identifiers offline using crypto.getRandomValues."
	/>
	<link rel="canonical" href={canonicalUrl} />
	<meta property="og:type" content="website" />
	<meta property="og:site_name" content="Converty" />
	<meta property="og:title" content="UUID v4, v7 & ULID Generator — Converty" />
	<meta
		property="og:description"
		content="Generate bulk UUID v4, timestamp-ordered UUID v7 and ULID identifiers offline using crypto.getRandomValues."
	/>
	<meta property="og:url" content={canonicalUrl} />
	<meta name="twitter:card" content="summary" />
</svelte:head>

<DevWorkbench {tool} />
