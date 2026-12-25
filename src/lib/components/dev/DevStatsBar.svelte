<script lang="ts">
	import { formatBytes } from '#lib/core/format';

	let {
		inputBytes,
		outputBytes,
		lines,
		status,
		usedWorker = false
	}: {
		inputBytes: number;
		outputBytes: number;
		lines: number;
		status: 'idle' | 'valid' | 'error';
		usedWorker?: boolean;
	} = $props();

	const deltaPct = $derived.by(() => {
		if (inputBytes === 0 || outputBytes === 0) return null;
		return Math.round(((outputBytes - inputBytes) / inputBytes) * 100);
	});
</script>

<div
	class="flex flex-wrap items-center justify-between gap-2 rounded-[var(--radius-md)] border border-line bg-bone px-3 py-2 t-caption text-body"
>
	<div class="flex flex-wrap items-center gap-x-4 gap-y-1 tabular">
		<span>
			Input: <strong class="text-ink">{formatBytes(inputBytes)}</strong>
		</span>
		<span>
			Output: <strong class="text-ink">{formatBytes(outputBytes)}</strong>
			{#if deltaPct !== null && deltaPct !== 0}
				<span class="text-mute">
					({deltaPct > 0 ? `+${deltaPct}` : deltaPct}%)
				</span>
			{/if}
		</span>
		<span>
			Lines: <strong class="text-ink">{lines}</strong>
		</span>
		{#if usedWorker}
			<span class="text-mute">Processed in worker</span>
		{/if}
	</div>

	<div class="flex items-center gap-2">
		{#if status === 'valid'}
			<span class="badge badge-success">Valid</span>
		{:else if status === 'error'}
			<span class="badge badge-danger">Invalid</span>
		{:else}
			<span class="badge badge-neutral">Ready</span>
		{/if}
	</div>
</div>
