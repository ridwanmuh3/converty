<script lang="ts">
	import { resolve } from '$app/paths';
	import DataDiffWorkbench from '#lib/components/dev/DataDiffWorkbench.svelte';
	import { SITE_ORIGIN } from '#lib/core/site';

	const canonicalUrl = `${SITE_ORIGIN}${resolve('/')}data-diff/`;
</script>

<svelte:head>
	<title>JSON & YAML Semantic Diff — Converty</title>
	<meta
		name="description"
		content="Compare two JSON or YAML documents structurally in your browser, ignoring key order and showing added, removed and changed paths."
	/>
	<link rel="canonical" href={canonicalUrl} />
	<meta property="og:type" content="website" />
	<meta property="og:site_name" content="Converty" />
	<meta property="og:title" content="JSON & YAML Semantic Diff — Converty" />
	<meta
		property="og:description"
		content="Compare two JSON or YAML documents structurally in your browser, ignoring key order and showing added, removed and changed paths."
	/>
	<meta property="og:url" content={canonicalUrl} />
	<meta name="twitter:card" content="summary" />
</svelte:head>

<DataDiffWorkbench />
