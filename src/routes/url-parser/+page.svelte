<script lang="ts">
	import { resolve } from '$app/paths';
	import DevWorkbench from '#lib/components/dev/DevWorkbench.svelte';
	import { getDevTool } from '#lib/dev-tools';
	import { SITE_ORIGIN } from '#lib/core/site';

	const tool = getDevTool('url-parser')!;
	const canonicalUrl = `${SITE_ORIGIN}${resolve('/')}url-parser/`;
</script>

<svelte:head>
	<title>URL & Query String Parser — Converty</title>
	<meta
		name="description"
		content="Parse URLs and query strings into JSON, build query strings from JSON, or encode and decode URI components locally."
	/>
	<link rel="canonical" href={canonicalUrl} />
	<meta property="og:type" content="website" />
	<meta property="og:site_name" content="Converty" />
	<meta property="og:title" content="URL & Query String Parser — Converty" />
	<meta
		property="og:description"
		content="Parse URLs and query strings into JSON, build query strings from JSON, or encode and decode URI components locally."
	/>
	<meta property="og:url" content={canonicalUrl} />
	<meta name="twitter:card" content="summary" />
</svelte:head>

<DevWorkbench {tool} />
