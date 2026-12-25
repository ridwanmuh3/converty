<script lang="ts">
	import { onDestroy, onMount } from 'svelte';
	import FidelityBadge from '#lib/components/FidelityBadge.svelte';
	import Footer from '#lib/components/Footer.svelte';
	import Icon from '#lib/components/Icon.svelte';
	import Nav from '#lib/components/Nav.svelte';
	import FailureCard from '#lib/components/FailureCard.svelte';
	import { downloadBlob } from '#lib/core/download';
	import { extensionOf } from '#lib/core/format';
	import { consumePendingHandoff } from '#lib/core/handoff.svelte';
	import { registerIntake } from '#lib/core/intake.svelte';
	import {
		isOptionsCustomized,
		loadStoredOptions,
		resetStoredOptions,
		saveStoredOptions
	} from '#lib/core/options-storage';
	import {
		disposeDevWorker,
		executeDevTransform,
		MAX_TEXT_BYTES,
		utf8Bytes
	} from '#lib/dev-tools/engine';
	import type { DevToolDef, DiagnosticError } from '#lib/dev-tools/types';
	import CodeEditor from './CodeEditor.svelte';
	import DevStatsBar from './DevStatsBar.svelte';

	let { tool }: { tool: DevToolDef } = $props();

	const defaultOptions = $derived.by(() =>
		Object.fromEntries(tool.options.map((opt) => [opt.key, opt.defaultValue]))
	);

	let options = $state<Record<string, string>>({});
	let input = $state('');
	let output = $state('');
	let outputExt = $state('txt');
	let outputMime = $state('text/plain');
	let notices = $state<string[]>([]);
	let error = $state<DiagnosticError | null>(null);
	let statusMessage = $state('');
	let running = $state(false);
	let usedWorker = $state(false);
	let fileInput = $state<HTMLInputElement | null>(null);
	let debounceTimer: ReturnType<typeof setTimeout> | null = null;
	let runSeq = 0;

	const inputBytes = $derived(utf8Bytes(input));
	const outputBytes = $derived(utf8Bytes(output));
	const outputLines = $derived(output ? output.split('\n').length : 0);
	const customized = $derived(isOptionsCustomized(options, defaultOptions));
	const status = $derived<'idle' | 'valid' | 'error'>(
		error ? 'error' : output.length > 0 ? 'valid' : 'idle'
	);

	function detectDirectionForText(text: string): Record<string, string> | null {
		const trimmed = text.trimStart();
		if (tool.slug === 'json-yaml') {
			if (trimmed.startsWith('{') || trimmed.startsWith('[')) {
				return { direction: 'json-to-yaml' };
			}
			if (trimmed.length > 0) {
				return { direction: 'yaml-to-json' };
			}
		}
		if (tool.slug === 'json-csv') {
			if (trimmed.startsWith('{') || trimmed.startsWith('[')) {
				return { direction: 'json-to-csv' };
			}
		}
		return null;
	}

	async function runTransform(action?: 'format' | 'minify' | 'validate') {
		if (!input.trim()) {
			output = '';
			notices = [];
			error = null;
			usedWorker = false;
			return;
		}
		const seq = (runSeq += 1);
		running = true;
		try {
			const { result, usedWorker: ranInWorker } = await executeDevTransform({
				slug: tool.slug,
				input,
				options: { ...options },
				action
			});
			// Discard stale replies if the user edited input while the worker ran.
			if (seq !== runSeq) return;
			usedWorker = ranInWorker;
			notices = result.notices;
			if (result.ok) {
				output = result.output;
				outputExt = result.outputExt;
				outputMime = result.outputMime;
				error = null;
			} else {
				output = '';
				error = result.error ?? { message: 'Could not transform input.' };
			}
		} finally {
			if (seq === runSeq) running = false;
		}
	}

	function scheduleRun() {
		if (debounceTimer) clearTimeout(debounceTimer);
		// Skip auto-debounce for very large pastes to let users hit the explicit button if desired.
		const delay = inputBytes > 200 * 1024 ? 400 : 150;
		debounceTimer = setTimeout(() => {
			void runTransform();
		}, delay);
	}

	function updateOption(key: string, value: string) {
		options = { ...options, [key]: value };
		saveStoredOptions(tool.slug, options);
		if (input.trim()) void runTransform();
	}

	function resetOptions() {
		resetStoredOptions(tool.slug);
		options = { ...defaultOptions };
		statusMessage = 'Options reset to defaults.';
		if (input.trim()) void runTransform();
	}

	function swapDirection() {
		if (!tool.bidirectional) return;
		const nextInput = output || input;
		if (tool.slug === 'toml-converter') {
			const nextFrom = options.to ?? 'json';
			const nextTo = options.from ?? 'toml';
			options = { ...options, from: nextFrom, to: nextTo };
		} else if (tool.directionKey) {
			const key = tool.directionKey;
			const optDef = tool.options.find((o) => o.key === key);
			const choices = optDef?.choices ?? [];
			if (choices.length >= 2) {
				const current = options[key] ?? optDef?.defaultValue;
				const next = choices.find((c) => c.value !== current)?.value ?? choices[0].value;
				options = { ...options, [key]: next };
			}
		}
		saveStoredOptions(tool.slug, options);
		input = nextInput;
		void runTransform();
		statusMessage = 'Swapped direction.';
	}

	async function copyOutput() {
		if (!output) return;
		try {
			await navigator.clipboard.writeText(output);
			statusMessage = 'Output copied to clipboard.';
		} catch {
			statusMessage = 'Copy failed. Select the output text and copy manually.';
		}
	}

	function downloadOutput() {
		if (!output) return;
		const blob = new Blob([output], { type: outputMime });
		downloadBlob(blob, `${tool.slug}.${outputExt}`);
		statusMessage = `Downloaded ${tool.slug}.${outputExt}.`;
	}

	function loadSample() {
		input = tool.sample;
		const detected = detectDirectionForText(tool.sample);
		if (detected) {
			options = { ...options, ...detected };
		}
		void runTransform();
		statusMessage = 'Loaded sample payload.';
	}

	function clearAll() {
		input = '';
		output = '';
		notices = [];
		error = null;
		usedWorker = false;
		statusMessage = 'Cleared input and output.';
	}

	async function loadFiles(files: File[]) {
		const file = files[0];
		if (!file) return;
		if (file.size === 0) {
			error = { message: `“${file.name}” is empty (0 bytes).` };
			return;
		}
		if (file.size > MAX_TEXT_BYTES) {
			error = {
				message: `“${file.name}” is ${(file.size / 1024 / 1024).toFixed(1)} MB. Text tools are limited to ${MAX_TEXT_BYTES / 1024 / 1024} MB.`
			};
			return;
		}
		const head = new Uint8Array(await file.slice(0, 64).arrayBuffer());
		if (head.includes(0)) {
			error = {
				message: `“${file.name}” appears to be a binary file. Load a UTF-8 text file instead.`
			};
			return;
		}

		const text = await file.text();
		const ext = extensionOf(file.name);
		if (tool.slug === 'json-yaml') {
			if (ext === 'yaml' || ext === 'yml') {
				options = { ...options, direction: 'yaml-to-json' };
			} else if (ext === 'json') {
				options = { ...options, direction: 'json-to-yaml' };
			}
		} else if (tool.slug === 'json-csv') {
			if (ext === 'csv' || ext === 'tsv') {
				options = { ...options, direction: 'csv-to-json' };
			} else if (ext === 'json') {
				options = { ...options, direction: 'json-to-csv' };
			}
		} else if (tool.slug === 'toml-converter') {
			if (ext === 'toml') {
				options = { ...options, from: 'toml', to: options.to === 'toml' ? 'json' : options.to };
			} else if (ext === 'yaml' || ext === 'yml') {
				options = { ...options, from: 'yaml', to: 'toml' };
			} else if (ext === 'json') {
				options = { ...options, from: 'json', to: 'toml' };
			}
		}

		input = text;
		statusMessage = `Loaded ${file.name}.`;
		await runTransform();
	}

	function handleShortcut(event: KeyboardEvent) {
		if ((event.ctrlKey || event.metaKey) && event.key === 'Enter') {
			event.preventDefault();
			void runTransform();
		}
	}

	onMount(() => {
		options = loadStoredOptions(tool.slug, defaultOptions);
		outputExt = tool.outputExt;
		outputMime = tool.outputMime;

		const handoff = consumePendingHandoff();
		if (handoff && (!handoff.targetToolSlug || handoff.targetToolSlug === tool.slug)) {
			if (handoff.preselectedOptions) {
				options = { ...options, ...handoff.preselectedOptions };
			}
			if (handoff.files.length > 0) {
				void loadFiles(handoff.files);
			}
		}

		return registerIntake((files) => {
			void loadFiles(files);
		});
	});

	onDestroy(() => {
		if (debounceTimer) clearTimeout(debounceTimer);
		disposeDevWorker();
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
				<FidelityBadge fidelity={tool.fidelity} label={tool.fidelityTitle} />
			</div>
			<h1 class="t-display-lg mt-3 text-ink">{tool.name}</h1>
			<p class="t-body-lg mt-2 text-body">{tool.description}</p>
			<p class="t-caption mt-2 text-mute">
				Nothing is uploaded. Pasted text and dropped files stay in this tab and are never saved to
				storage.
			</p>
		</div>

		<div class="flex flex-wrap items-center gap-2">
			<input
				bind:this={fileInput}
				type="file"
				class="sr-only"
				accept={tool.acceptAttr}
				onchange={(event) => {
					if (event.currentTarget.files) {
						void loadFiles(Array.from(event.currentTarget.files));
						event.currentTarget.value = '';
					}
				}}
			/>
			<button
				type="button"
				class="btn btn-secondary btn-sm min-h-11 px-4"
				onclick={() => fileInput?.click()}
			>
				<Icon name="upload" size={16} />
				Load file
			</button>
			<button type="button" class="btn btn-secondary btn-sm min-h-11 px-4" onclick={loadSample}>
				Sample
			</button>
			<button type="button" class="btn btn-ghost btn-sm min-h-11 px-4" onclick={clearAll}>
				Clear
			</button>
		</div>
	</div>

	{#if tool.options.length > 0}
		<section
			aria-label="Options"
			class="mt-6 flex flex-wrap items-end gap-4 rounded-[var(--radius-md)] border border-line bg-bone p-4"
		>
			{#each tool.options as opt (opt.key)}
				<div class="flex min-w-[160px] flex-1 flex-col gap-1">
					<label for="dev-opt-{opt.key}" class="t-caption font-semibold text-ink">
						{opt.label}
					</label>
					{#if opt.type === 'select' && opt.choices}
						<select
							id="dev-opt-{opt.key}"
							class="input min-h-11"
							value={options[opt.key] ?? opt.defaultValue}
							onchange={(event) => updateOption(opt.key, event.currentTarget.value)}
						>
							{#each opt.choices as choice (choice.value)}
								<option value={choice.value}>{choice.label}</option>
							{/each}
						</select>
					{/if}
				</div>
			{/each}

			{#if customized}
				<button
					type="button"
					class="btn btn-ghost btn-sm min-h-11 px-3 text-body"
					onclick={resetOptions}
				>
					Reset options
				</button>
			{/if}
		</section>
	{/if}

	<div class="mt-6 flex flex-wrap items-center justify-between gap-2">
		<div class="flex flex-wrap items-center gap-2">
			<button
				type="button"
				class="btn btn-primary min-h-11 px-5"
				disabled={running}
				onclick={() => void runTransform('format')}
			>
				{running ? 'Working…' : tool.primaryActionLabel}
			</button>

			{#if tool.supportsMinify}
				<button
					type="button"
					class="btn btn-secondary min-h-11 px-4"
					disabled={running}
					onclick={() => void runTransform('minify')}
				>
					Minify
				</button>
			{/if}

			{#if tool.bidirectional}
				<button type="button" class="btn btn-secondary min-h-11 px-4" onclick={swapDirection}>
					<Icon name="swap" size={16} />
					Swap
				</button>
			{/if}
		</div>

		<div class="flex flex-wrap items-center gap-2">
			<button
				type="button"
				class="btn btn-secondary min-h-11 px-4"
				disabled={!output}
				onclick={() => void copyOutput()}
			>
				<Icon name="copy" size={16} />
				Copy
			</button>
			<button
				type="button"
				class="btn btn-secondary min-h-11 px-4"
				disabled={!output}
				onclick={downloadOutput}
			>
				<Icon name="download" size={16} />
				Download
			</button>
		</div>
	</div>

	<div class="mt-4">
		<DevStatsBar {inputBytes} {outputBytes} lines={outputLines} {status} {usedWorker} />
	</div>

	{#if error}
		<div id="dev-error-banner" class="mt-3">
			<FailureCard
				title={error.line
					? `Syntax error at line ${error.line}${error.column ? `, column ${error.column}` : ''}`
					: 'Could not transform input'}
				message={error.message}
				suggestion={error.snippet ? `Near: ${error.snippet}` : undefined}
			/>
		</div>
	{/if}

	{#if notices.length > 0}
		<ul class="mt-3 space-y-2" aria-live="polite">
			{#each notices as notice, idx (idx)}
				<li class="alert alert-info" role="status">
					<Icon name="alert" size={16} />
					<span>{notice}</span>
				</li>
			{/each}
		</ul>
	{/if}

	<div class="mt-4 grid gap-4 lg:grid-cols-2">
		<div class="flex flex-col gap-2">
			<label for="dev-input-editor" class="t-body-sm font-semibold text-ink">
				{tool.inputLabel}
				<span class="font-normal text-mute">(Ctrl/Cmd + Enter to run)</span>
			</label>
			<CodeEditor
				id="dev-input-editor"
				label={tool.inputLabel}
				bind:value={input}
				placeholder="Paste text here or drop a file anywhere on this page…"
				errorLine={error?.line}
				describedBy={error ? 'dev-error-banner' : undefined}
				oninput={scheduleRun}
				onkeydown={handleShortcut}
			/>
		</div>

		<div class="flex flex-col gap-2">
			<label for="dev-output-editor" class="t-body-sm font-semibold text-ink">
				Output ({outputExt.toUpperCase()})
			</label>
			<CodeEditor
				id="dev-output-editor"
				label="Formatted output"
				value={output}
				readonly={true}
				placeholder="Formatted or converted output appears here."
			/>
		</div>
	</div>

	<p class="sr-only" aria-live="polite">{statusMessage}</p>

	<section class="mt-10 grid gap-6 border-t border-line pt-8 md:grid-cols-2">
		<div>
			<h2 class="t-subtitle text-ink">Accuracy and format notes</h2>
			<p class="t-body-sm mt-2 text-body">{tool.fidelityNote}</p>
		</div>
		<div>
			<h2 class="t-subtitle text-ink">Known limits</h2>
			<ul class="mt-2 list-disc space-y-1 pl-5 t-body-sm text-body">
				{#each tool.limitations as item, idx (idx)}
					<li>{item}</li>
				{/each}
			</ul>
		</div>
	</section>
</main>

<Footer />
