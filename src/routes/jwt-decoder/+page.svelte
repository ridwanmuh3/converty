<script lang="ts">
	import { resolve } from '$app/paths';
	import DevWorkbench from '#lib/components/dev/DevWorkbench.svelte';
	import { getDevTool } from '#lib/dev-tools';
	import { SITE_ORIGIN } from '#lib/core/site';

	const tool = getDevTool('jwt-decoder')!;
	const canonicalUrl = `${SITE_ORIGIN}${resolve('/')}jwt-decoder/`;
</script>

<svelte:head>
	<title>JWT Decoder (Offline Inspector) — Converty</title>
	<meta
		name="description"
		content="Inspect JWT headers, payloads and expiry timestamps offline in your browser. Nothing is uploaded; signatures are not verified."
	/>
	<link rel="canonical" href={canonicalUrl} />
	<meta property="og:type" content="website" />
	<meta property="og:site_name" content="Converty" />
	<meta property="og:title" content="JWT Decoder (Offline Inspector) — Converty" />
	<meta
		property="og:description"
		content="Inspect JWT headers, payloads and expiry timestamps offline in your browser. Nothing is uploaded; signatures are not verified."
	/>
	<meta property="og:url" content={canonicalUrl} />
	<meta name="twitter:card" content="summary" />
</svelte:head>

<DevWorkbench {tool} />
