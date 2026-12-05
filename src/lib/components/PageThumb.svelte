<script lang="ts">
	import { onMount } from 'svelte';

	let {
		page,
		label,
		rotation = 0,
		request
	}: {
		/** Zero-based source page. Fixed for the life of a mounted card. */
		page: number;
		/** Alt text naming the page. */
		label: string;
		rotation?: number;
		request: (page: number, rotation: number, maxWidth: number) => Promise<Blob>;
	} = $props();

	const MAX_WIDTH = 320;

	let host = $state<HTMLDivElement | null>(null);
	let url = $state('');
	/** Rotation the drawn bitmap was made for; a turn re-draws it instead of CSS-scaling. */
	let drawnFor = $state<number | null>(null);
	let failed = $state(false);
	let visible = $state(false);
	let disposed = false;

	function clear() {
		if (url) URL.revokeObjectURL(url);
		url = '';
		drawnFor = null;
		failed = false;
	}

	async function paint() {
		const turn = rotation;
		try {
			const blob = await request(page, turn, MAX_WIDTH);
			// The card may have scrolled away, gone, or turned again while this drew.
			if (disposed || !visible || turn !== rotation) return;
			if (url) URL.revokeObjectURL(url);
			url = URL.createObjectURL(blob);
			drawnFor = turn;
		} catch {
			if (!disposed && turn === rotation) failed = true;
		}
	}

	// A quarter turn swaps the axes, so the page is drawn sideways, not squeezed.
	$effect(() => {
		if (visible && drawnFor !== rotation) void paint();
	});

	onMount(() => {
		const node = host;
		if (!node) return;
		// Thumbnails are the only thing here that grows with the document, so a page
		// exists as a bitmap only while it is on screen. Scrolling away releases it.
		const observer = new IntersectionObserver((entries) => {
			const entry = entries[entries.length - 1];
			visible = entry.isIntersecting;
			if (!visible) clear();
		});
		observer.observe(node);
		return () => {
			disposed = true;
			observer.disconnect();
			clear();
		};
	});
</script>

<div
	bind:this={host}
	class="flex h-44 w-full items-center justify-center overflow-hidden rounded-[var(--radius-sm)] border border-line bg-bone"
>
	{#if url}
		<img src={url} alt={label} class="max-h-full max-w-full object-contain" draggable="false" />
	{:else if failed}
		<span class="t-caption px-2 text-center text-mute">Preview unavailable</span>
	{:else}
		<span class="skeleton block h-full w-full" aria-hidden="true"></span>
	{/if}
</div>
