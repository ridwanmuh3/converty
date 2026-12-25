<script lang="ts">
	import FailureCard from '#lib/components/FailureCard.svelte';
	import FidelityBadge from '#lib/components/FidelityBadge.svelte';
	import Footer from '#lib/components/Footer.svelte';
	import Icon from '#lib/components/Icon.svelte';
	import Nav from '#lib/components/Nav.svelte';
	import {
		formatDiffValue,
		runSemanticDiff,
		type DiffFormat,
		type SemanticDiffResult
	} from '#lib/dev-tools/transforms/diff';
	import CodeEditor from './CodeEditor.svelte';

	const SAMPLE_LEFT = JSON.stringify(
		{
			service: 'converty',
			version: 5,
			privacy: { uploads: false, offline: true },
			formats: ['json', 'yaml', 'csv'],
			legacy: true
		},
		null,
		2
	);
	const SAMPLE_RIGHT = JSON.stringify(
		{
			privacy: { offline: true, uploads: false },
			service: 'converty',
			version: 6,
			formats: ['json', 'yaml', 'csv', 'toml'],
			wave: 3
		},
		null,
		2
	);

	let leftText = $state('');
	let rightText = $state('');
	let format = $state<DiffFormat>('auto');
	let ignoreArrayOrder = $state(false);
	let result = $state<SemanticDiffResult | null>(null);
	let running = $state(false);

	async function compare() {
		running = true;
		try {
			result = await runSemanticDiff(leftText, rightText, { format, ignoreArrayOrder });
		} finally {
			running = false;
		}
	}

	function loadSample() {
		leftText = SAMPLE_LEFT;
		rightText = SAMPLE_RIGHT;
		format = 'auto';
		void compare();
	}

	function swapSides() {
		const prev = leftText;
		leftText = rightText;
		rightText = prev;
		if (leftText.trim() && rightText.trim()) void compare();
	}

	function clearAll() {
		leftText = '';
		rightText = '';
		result = null;
	}
</script>

<Nav />

<main id="main" class="mx-auto max-w-[1200px] px-5 py-10 md:px-6 md:py-14 lg:px-8">
	<div class="flex flex-wrap items-start justify-between gap-4 border-b border-line pb-6">
		<div class="max-w-[680px]">
			<div class="flex flex-wrap items-center gap-2">
				<span class="badge badge-neutral">
					<span class="h-1.5 w-1.5 rounded-full bg-success" aria-hidden="true"></span>
					100% in your browser
				</span>
				<FidelityBadge fidelity="good" label="Ignores key order" />
			</div>
			<h1 class="t-display-lg mt-3 text-ink">JSON / YAML Semantic Diff</h1>
			<p class="t-body-lg mt-2 text-body">
				Compare two JSON or YAML documents by structure instead of raw lines. Reordered object keys
				do not produce noise.
			</p>
			<p class="t-caption mt-2 text-mute">
				Nothing is uploaded. Both documents stay in this tab and are never saved to storage.
			</p>
		</div>

		<div class="flex flex-wrap items-center gap-2">
			<button type="button" class="btn btn-secondary btn-sm min-h-11 px-4" onclick={loadSample}>
				Sample
			</button>
			<button type="button" class="btn btn-secondary btn-sm min-h-11 px-4" onclick={swapSides}>
				<Icon name="swap" size={16} />
				Swap
			</button>
			<button type="button" class="btn btn-ghost btn-sm min-h-11 px-4" onclick={clearAll}>
				Clear
			</button>
		</div>
	</div>

	<section
		aria-label="Diff options"
		class="mt-6 flex flex-wrap items-end gap-4 rounded-[var(--radius-md)] border border-line bg-bone p-4"
	>
		<div class="flex min-w-[160px] flex-col gap-1">
			<label for="diff-format" class="t-caption font-semibold text-ink">Format</label>
			<select id="diff-format" class="input min-h-11" bind:value={format}>
				<option value="auto">Auto-detect (JSON / YAML)</option>
				<option value="json">JSON</option>
				<option value="yaml">YAML</option>
			</select>
		</div>

		<label class="flex min-h-11 cursor-pointer items-center gap-2 t-body-sm text-ink">
			<input type="checkbox" class="h-4 w-4" bind:checked={ignoreArrayOrder} />
			Ignore array order
		</label>

		<button
			type="button"
			class="btn btn-primary min-h-11 px-5"
			disabled={running}
			onclick={() => void compare()}
		>
			{running ? 'Comparing…' : 'Compare'}
		</button>
	</section>

	<div class="mt-4 grid gap-4 lg:grid-cols-2">
		<div class="flex flex-col gap-2">
			<label for="diff-left" class="t-body-sm font-semibold text-ink">Original (Left)</label>
			<CodeEditor
				id="diff-left"
				label="Original JSON or YAML"
				bind:value={leftText}
				placeholder="Paste original JSON or YAML…"
				errorLine={result?.error?.side === 'left' ? result.error.detail.line : undefined}
			/>
		</div>
		<div class="flex flex-col gap-2">
			<label for="diff-right" class="t-body-sm font-semibold text-ink">Modified (Right)</label>
			<CodeEditor
				id="diff-right"
				label="Modified JSON or YAML"
				bind:value={rightText}
				placeholder="Paste modified JSON or YAML…"
				errorLine={result?.error?.side === 'right' ? result.error.detail.line : undefined}
			/>
		</div>
	</div>

	{#if result?.error}
		<div class="mt-4">
			<FailureCard
				title={`Syntax error in ${result.error.side} input${result.error.detail.line ? ` (line ${result.error.detail.line})` : ''}`}
				message={result.error.detail.message}
			/>
		</div>
	{:else if result?.ok}
		<section
			class="mt-6 rounded-[var(--radius-md)] border border-line bg-surface p-4"
			aria-live="polite"
		>
			<div class="flex flex-wrap items-center justify-between gap-2 border-b border-line pb-3">
				<h2 class="t-subtitle text-ink">
					{result.summary.total === 0
						? 'No semantic differences found'
						: `${result.summary.total} difference${result.summary.total === 1 ? '' : 's'} found`}
				</h2>
				<div class="flex flex-wrap gap-2 t-caption tabular">
					<span class="badge badge-success">+{result.summary.added} added</span>
					<span class="badge badge-danger">−{result.summary.removed} removed</span>
					<span class="badge badge-info">~{result.summary.changed} changed</span>
				</div>
			</div>

			{#if result.diffs.length > 0}
				<div class="mt-3 overflow-x-auto">
					<table class="w-full text-left t-body-sm">
						<thead>
							<tr class="border-b border-line text-mute">
								<th class="py-2 pr-3 font-semibold">Path</th>
								<th class="py-2 pr-3 font-semibold">Change</th>
								<th class="py-2 pr-3 font-semibold">Before</th>
								<th class="py-2 font-semibold">After</th>
							</tr>
						</thead>
						<tbody class="divide-y divide-line font-mono text-xs">
							{#each result.diffs as diff (`${diff.kind}:${diff.path}`)}
								<tr>
									<td class="py-2 pr-3 text-ink">{diff.path}</td>
									<td class="py-2 pr-3">
										<span
											class="badge {diff.kind === 'added'
												? 'badge-success'
												: diff.kind === 'removed'
													? 'badge-danger'
													: 'badge-info'}"
										>
											{diff.kind}
										</span>
									</td>
									<td class="py-2 pr-3 text-body break-all">{formatDiffValue(diff.before)}</td>
									<td class="py-2 text-ink break-all">{formatDiffValue(diff.after)}</td>
								</tr>
							{/each}
						</tbody>
					</table>
				</div>
			{/if}
		</section>
	{/if}
</main>

<Footer />
