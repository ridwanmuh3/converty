<script lang="ts">
	import { resolve } from '$app/paths';
	import RegexTesterWorkbench from '#lib/components/dev/RegexTesterWorkbench.svelte';
	import { SITE_ORIGIN } from '#lib/core/site';

	const canonicalUrl = `${SITE_ORIGIN}${resolve('/')}regex-tester/`;
</script>

<svelte:head>
	<title>Regex Tester (ReDoS-Safe Worker) — Converty</title>
	<meta
		name="description"
		content="Test JavaScript regular expressions locally with match highlighting and capture groups inside a cancellable worker with a 1.5s timeout."
	/>
	<link rel="canonical" href={canonicalUrl} />
	<meta property="og:type" content="website" />
	<meta property="og:site_name" content="Converty" />
	<meta property="og:title" content="Regex Tester (ReDoS-Safe Worker) — Converty" />
	<meta
		property="og:description"
		content="Test JavaScript regular expressions locally with match highlighting and capture groups inside a cancellable worker with a 1.5s timeout."
	/>
	<meta property="og:url" content={canonicalUrl} />
	<meta name="twitter:card" content="summary" />
</svelte:head>

<RegexTesterWorkbench />
