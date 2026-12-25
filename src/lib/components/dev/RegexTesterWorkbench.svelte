<script lang="ts">
	import { onDestroy } from 'svelte';
	import FailureCard from '#lib/components/FailureCard.svelte';
	import FidelityBadge from '#lib/components/FidelityBadge.svelte';
	import Footer from '#lib/components/Footer.svelte';
	import Nav from '#lib/components/Nav.svelte';
	import type { RegexTestResult } from '#lib/dev-tools/transforms/regex';
	import { disposeRegexWorker, testRegexSafely } from '#lib/workers/regex';

	let pattern = $state('');
	let flags = $state('g');
	let text = $state('');
	let result = $state<RegexTestResult | null>(null);
	let running = $state(false);
	let runSeq = 0;

	const segments = $derived.by(() => {
		if (!result?.ok || result.matches.length === 0) {
			return [{ text, matched: false, idx: -1 }];
		}
		const out: Array<{ text: string; matched: boolean; idx: number }> = [];
		let cursor = 0;
		for (let i = 0; i < result.matches.length; i += 1) {
			const m = result.matches[i];
			if (m.index < cursor) continue;
			if (m.index > cursor) {
				out.push({ text: text.slice(cursor, m.index), matched: false, idx: -1 });
			}
			out.push({ text: text.slice(m.index, m.end), matched: true, idx: i + 1 });
			cursor = m.end;
		}
		if (cursor < text.length) {
			out.push({ text: text.slice(cursor), matched: false, idx: -1 });
		}
		return out;
	});

	async function run() {
		const seq = (runSeq += 1);
		running = true;
		try {
			const next = await testRegexSafely(pattern, flags, text);
			if (seq !== runSeq) return;
			result = next;
		} finally {
			if (seq === runSeq) running = false;
		}
	}

	function loadSample() {
		pattern = '(?<key>\\w+)=(?<val>[^\\s&]+)';
		flags = 'g';
		text = 'service=converty mode=offline uploads=false formats=json,yaml';
		void run();
	}

	function clearAll() {
		pattern = '';
		text = '';
		result = null;
	}

	onDestroy(() => {
		disposeRegexWorker();
	});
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
				<FidelityBadge fidelity="good" label="ReDoS timeout guard" />
			</div>
			<h1 class="t-display-lg mt-3 text-ink">Regex Tester</h1>
			<p class="t-body-lg mt-2 text-body">
				Test JavaScript regular expressions with match highlighting and capture groups inside a
				cancellable worker with a 1.5s timeout.
			</p>
			<p class="t-caption mt-2 text-mute">
				Nothing is uploaded. Patterns and sample text stay in this tab and are never saved to
				storage.
			</p>
		</div>

		<div class="flex flex-wrap items-center gap-2">
			<button type="button" class="btn btn-secondary btn-sm min-h-11 px-4" onclick={loadSample}>
				Sample
			</button>
			<button type="button" class="btn btn-ghost btn-sm min-h-11 px-4" onclick={clearAll}>
				Clear
			</button>
		</div>
	</div>

	<section
		aria-label="Regular expression controls"
		class="mt-6 flex flex-wrap items-end gap-3 rounded-[var(--radius-md)] border border-line bg-bone p-4"
	>
		<div class="flex min-w-[220px] flex-1 flex-col gap-1">
			<label for="regex-pattern" class="t-caption font-semibold text-ink">Pattern</label>
			<input
				id="regex-pattern"
				type="text"
				class="input min-h-11 font-mono"
				placeholder="e.g. (\w+)=(\d+)"
				bind:value={pattern}
				onkeydown={(e) => {
					if (e.key === 'Enter') void run();
				}}
			/>
		</div>

		<div class="flex w-[120px] flex-col gap-1">
			<label for="regex-flags" class="t-caption font-semibold text-ink">Flags</label>
			<input
				id="regex-flags"
				type="text"
				class="input min-h-11 font-mono"
				placeholder="gimsu"
				bind:value={flags}
			/>
		</div>

		<button
			type="button"
			class="btn btn-primary min-h-11 px-5"
			disabled={running}
			onclick={() => void run()}
		>
			{running ? 'Testing…' : 'Test regex'}
		</button>
	</section>

	<div class="mt-4 flex flex-col gap-2">
		<label for="regex-text" class="t-body-sm font-semibold text-ink">Test text</label>
		<textarea
			id="regex-text"
			bind:value={text}
			placeholder="Paste text to match against…"
			spellcheck="false"
			class="w-full rounded-[var(--radius-md)] border border-line bg-surface p-3 font-mono text-[13px] leading-[1.6] text-ink outline-none focus:border-primary"
			style="min-height: 10rem;"
		></textarea>
	</div>

	{#if result?.error}
		<div class="mt-4">
			<FailureCard
				title={result.timedOut ? 'Regex timed out (ReDoS guard)' : 'Invalid regular expression'}
				message={result.error}
			/>
		</div>
	{:else if result?.ok}
		<section class="mt-6 space-y-4" aria-live="polite">
			<div class="rounded-[var(--radius-md)] border border-line bg-surface p-4">
				<div class="flex flex-wrap items-center justify-between gap-2 border-b border-line pb-2">
					<h2 class="t-subtitle text-ink">
						{result.matches.length} match{result.matches.length === 1 ? '' : 'es'}
					</h2>
					{#if result.truncated}
						<span class="badge badge-info">Showing first 1000 matches</span>
					{/if}
				</div>
				<pre
					class="mt-3 whitespace-pre-wrap break-words font-mono text-[13px] leading-[1.7] text-ink">{#each segments as seg, i (i)}{#if seg.matched}<mark
								class="rounded-[3px] bg-primary/20 px-0.5 text-ink outline-1 outline-primary/40"
								>{seg.text || '∅'}</mark
							>{:else}{seg.text}{/if}{/each}</pre>
			</div>

			{#if result.matches.length > 0}
				<div class="overflow-x-auto rounded-[var(--radius-md)] border border-line bg-surface p-4">
					<h3 class="t-subtitle text-ink mb-2">Matches &amp; capture groups</h3>
					<table class="w-full text-left t-body-sm">
						<thead>
							<tr class="border-b border-line text-mute">
								<th class="py-2 pr-3 font-semibold">#</th>
								<th class="py-2 pr-3 font-semibold">Range</th>
								<th class="py-2 pr-3 font-semibold">Match</th>
								<th class="py-2 font-semibold">Groups</th>
							</tr>
						</thead>
						<tbody class="divide-y divide-line font-mono text-xs">
							{#each result.matches.slice(0, 100) as m, idx (idx)}
								<tr>
									<td class="py-2 pr-3 text-mute">{idx + 1}</td>
									<td class="py-2 pr-3 text-mute tabular">{m.index}–{m.end}</td>
									<td class="py-2 pr-3 text-ink break-all">{JSON.stringify(m.text)}</td>
									<td class="py-2 text-body break-all">
										{Object.keys(m.namedGroups).length > 0
											? JSON.stringify(m.namedGroups)
											: m.groups.length > 0
												? JSON.stringify(m.groups)
												: '—'}
									</td>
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
