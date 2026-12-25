<script lang="ts">
	import { resolve } from '$app/paths';
	import DevWorkbench from '#lib/components/dev/DevWorkbench.svelte';
	import { getDevTool } from '#lib/dev-tools';
	import { SITE_ORIGIN } from '#lib/core/site';

	const tool = getDevTool('hash-generator')!;
	const canonicalUrl = `${SITE_ORIGIN}${resolve('/')}hash-generator/`;
</script>

<svelte:head>
	<title>Hash & HMAC Generator (SHA-256/512) — Converty</title>
	<meta
		name="description"
		content="Generate SHA-256, SHA-384, SHA-512 and HMAC signatures locally via the Web Crypto API. Secrets never leave your browser."
	/>
	<link rel="canonical" href={canonicalUrl} />
	<meta property="og:type" content="website" />
	<meta property="og:site_name" content="Converty" />
	<meta property="og:title" content="Hash & HMAC Generator (SHA-256/512) — Converty" />
	<meta
		property="og:description"
		content="Generate SHA-256, SHA-384, SHA-512 and HMAC signatures locally via the Web Crypto API. Secrets never leave your browser."
	/>
	<meta property="og:url" content={canonicalUrl} />
	<meta name="twitter:card" content="summary" />
</svelte:head>

<DevWorkbench {tool} />
