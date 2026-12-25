<script lang="ts">
	let {
		id,
		label,
		value = $bindable(''),
		placeholder = '',
		readonly = false,
		errorLine,
		describedBy,
		oninput,
		onkeydown
	}: {
		id: string;
		label: string;
		value: string;
		placeholder?: string;
		readonly?: boolean;
		errorLine?: number;
		describedBy?: string;
		oninput?: () => void;
		onkeydown?: (event: KeyboardEvent) => void;
	} = $props();

	let gutterEl = $state<HTMLDivElement | null>(null);
	let textareaEl = $state<HTMLTextAreaElement | null>(null);

	const lineCount = $derived.by(() => {
		if (!value) return 1;
		let count = 1;
		for (let i = 0; i < value.length; i += 1) {
			if (value.charCodeAt(i) === 10) count += 1;
		}
		return count;
	});

	// Cap rendered gutter rows on huge payloads so DOM node count stays bounded.
	const renderedLines = $derived(Math.min(lineCount, 5000));
	const truncatedGutter = $derived(lineCount > 5000);

	function syncScroll() {
		if (gutterEl && textareaEl) {
			gutterEl.scrollTop = textareaEl.scrollTop;
		}
	}
</script>

<div
	class="relative flex overflow-hidden rounded-[var(--radius-md)] border border-line bg-surface focus-within:border-primary"
	class:border-danger={Boolean(errorLine)}
>
	<div
		bind:this={gutterEl}
		aria-hidden="true"
		class="select-none overflow-hidden border-r border-line bg-bone py-3 text-right font-mono text-xs leading-[1.6] text-mute tabular"
		style="min-width: 3rem; max-height: 26rem; padding-right: 0.5rem; padding-left: 0.375rem;"
	>
		{#each Array.from({ length: renderedLines }, (_, idx) => idx + 1) as num (num)}
			<div
				class="px-1 rounded-[2px]"
				class:bg-danger={errorLine === num}
				class:text-white={errorLine === num}
				class:font-semibold={errorLine === num}
			>
				{num}
			</div>
		{/each}
		{#if truncatedGutter}
			<div class="px-1 text-mute">…</div>
		{/if}
	</div>

	<textarea
		{id}
		bind:this={textareaEl}
		bind:value
		{readonly}
		{placeholder}
		aria-label={label}
		aria-invalid={Boolean(errorLine)}
		aria-describedby={describedBy}
		spellcheck="false"
		autocapitalize="off"
		autocomplete="off"
		wrap="off"
		class="w-full resize-y bg-transparent p-3 font-mono text-[13px] leading-[1.6] text-ink outline-none placeholder:text-mute"
		style="min-height: 18rem; max-height: 26rem; tab-size: 2;"
		onscroll={syncScroll}
		{oninput}
		{onkeydown}
	></textarea>
</div>
