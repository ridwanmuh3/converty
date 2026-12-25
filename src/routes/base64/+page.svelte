<script lang="ts">
	import { resolve } from '$app/paths';
	import DevWorkbench from '#lib/components/dev/DevWorkbench.svelte';
	import { getDevTool } from '#lib/dev-tools';
	import { SITE_ORIGIN } from '#lib/core/site';

	const tool = getDevTool('base64')!;
	const canonicalUrl = `${SITE_ORIGIN}${resolve('/')}base64/`;
</script>

<svelte:head>
	<title>Base64 Encoder & Decoder — Converty</title>
	<meta
		name="description"
		content="Encode or decode UTF-8 text and Base64 locally in your browser with URL-safe and data URL options. Nothing is uploaded."
	/>
	<link rel="canonical" href={canonicalUrl} />
	<meta property="og:type" content="website" />
	<meta property="og:site_name" content="Converty" />
	<meta property="og:title" content="Base64 Encoder & Decoder — Converty" />
	<meta
		property="og:description"
		content="Encode or decode UTF-8 text and Base64 locally in your browser with URL-safe and data URL options. Nothing is uploaded."
	/>
	<meta property="og:url" content={canonicalUrl} />
	<meta name="twitter:card" content="summary" />
</svelte:head>

<DevWorkbench {tool} />
