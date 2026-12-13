<script lang="ts">
	import { resolve } from '$app/paths';
	import { onMount } from 'svelte';
	import DropZone from '#lib/components/DropZone.svelte';
	import FidelityBadge from '#lib/components/FidelityBadge.svelte';
	import Footer from '#lib/components/Footer.svelte';
	import Icon from '#lib/components/Icon.svelte';
	import Nav from '#lib/components/Nav.svelte';
	import PageThumb from '#lib/components/PageThumb.svelte';
	import { downloadBlob } from '#lib/core/download';
	import { baseName, formatBytes } from '#lib/core/format';
	import { registerIntake } from '#lib/core/intake.svelte';
	import { LIMITS, LIMIT_LINE } from '#lib/core/limits';
	import { openPdfPreview, type PdfPagePreviewSession } from '#lib/core/preview';
	import { SITE_ORIGIN } from '#lib/core/site';
	import { writePageArrangement } from '#lib/pipelines/pdf-pages';

	interface Entry {
		/** Stable identity for the keyed list; a duplicated page needs its own card. */
		key: number;
		/** Zero-based page in the opened document. */
		page: number;
		/** Clockwise rotation added to the page's own rotation. */
		rotation: number;
	}

	let source = $state<File | null>(null);
	let entries = $state<Entry[]>([]);
	/** Deletions kept in order so a restore puts each page back where it was. */
	let removed = $state<{ entry: Entry; index: number }[]>([]);
	let result = $state<Blob | null>(null);
	let busy = $state(false);
	let opening = $state(false);
	let error = $state('');
	let status = $state('');
	/** Index of the card a drag is hovering, for the drop indicator. */
	let dropTarget = $state(-1);
	let dragIndex = $state(-1);

	let nextKey = 1;
	let session: PdfPagePreviewSession | null = null;
	/**
	 * Rendering reuses one canvas inside the session, so requests are chained:
	 * a grid of thumbnails still draws one page at a time.
	 */
	let renderChain: Promise<unknown> = Promise.resolve();

	const canonicalUrl = `${SITE_ORIGIN}${resolve('/')}pdf-editor/`;
	const pageCount = $derived(entries.length);
	const changed = $derived(
		removed.length > 0 ||
			entries.some((entry, index) => entry.page !== index || entry.rotation !== 0)
	);

	async function openDocument(files: File[]) {
		const file = files.find(
			(candidate) => /\.pdf$/i.test(candidate.name) || candidate.type === 'application/pdf'
		);
		if (!file) {
			error = 'That file is not a PDF. Open a .pdf file to arrange its pages.';
			return;
		}
		if (file.size > LIMITS.maxFileBytes) {
			error = `“${file.name}” is ${(file.size / 1024 / 1024).toFixed(1)} MB. The limit is ${LIMITS.maxFileBytes / 1024 / 1024} MB per file.`;
			return;
		}

		opening = true;
		error = '';
		result = null;
		removed = [];
		entries = [];
		await session?.close().catch(() => {});
		session = null;

		try {
			const next = await openPdfPreview(file);
			if (next.pageCount > LIMITS.maxPdfPages) {
				const count = next.pageCount;
				await next.close();
				throw new Error(
					`“${file.name}” has ${count} pages. The limit is ${LIMITS.maxPdfPages} pages per PDF.`
				);
			}
			session = next;
			source = file;
			entries = Array.from({ length: next.pageCount }, (_, page) => ({
				key: nextKey++,
				page,
				rotation: 0
			}));
			status = `${file.name} opened with ${next.pageCount} ${next.pageCount === 1 ? 'page' : 'pages'}.`;
		} catch (cause) {
			source = null;
			error = cause instanceof Error ? cause.message : 'That PDF could not be opened.';
		} finally {
			opening = false;
		}
	}

	function requestRender(page: number, rotation: number, maxWidth: number): Promise<Blob> {
		const run = renderChain.then(() => {
			if (!session) throw new Error('No document is open.');
			return session.render(page, { maxWidth, rotation });
		});
		renderChain = run.catch(() => {});
		return run;
	}

	function announce(text: string) {
		status = text;
		// A successful edit supersedes a refusal about an earlier one.
		error = '';
	}

	function move(from: number, to: number) {
		if (from === to || from < 0 || to < 0 || from >= entries.length || to >= entries.length) return;
		const next = [...entries];
		const [moved] = next.splice(from, 1);
		next.splice(to, 0, moved);
		entries = next;
		announce(`Page moved to position ${to + 1} of ${next.length}.`);
	}

	function rotate(index: number, degrees: number) {
		const entry = entries[index];
		if (!entry) return;
		const rotation = (entry.rotation + degrees + 360) % 360;
		entries = entries.map((candidate, position) =>
			position === index ? { ...candidate, rotation } : candidate
		);
		announce(`Page ${index + 1} rotated ${degrees > 0 ? 'right' : 'left'}.`);
	}

	function duplicate(index: number) {
		const entry = entries[index];
		if (!entry) return;
		if (entries.length >= LIMITS.maxPdfPages) {
			error = `A PDF can hold ${LIMITS.maxPdfPages} pages here, so this document cannot grow further. Delete a page first.`;
			return;
		}
		const copy = { ...entry, key: nextKey++ };
		entries = [...entries.slice(0, index + 1), copy, ...entries.slice(index + 1)];
		announce(`Page ${index + 1} duplicated. The copy is now page ${index + 2}.`);
	}

	function remove(index: number) {
		const entry = entries[index];
		if (!entry) return;
		if (entries.length === 1) {
			error =
				'A PDF needs at least one page. Duplicate or restore pages before deleting the last one.';
			return;
		}
		entries = entries.filter((_, position) => position !== index);
		removed = [...removed, { entry, index }];
		announce(
			`Page ${index + 1} deleted. ${removed.length} ${removed.length === 1 ? 'page' : 'pages'} can be restored.`
		);
	}

	function restore() {
		if (removed.length === 0) return;
		const restored = [...entries];
		// Newest first, so each page lands next to where it was removed from.
		for (const { entry, index } of [...removed].reverse()) {
			restored.splice(Math.min(index, restored.length), 0, entry);
		}
		entries = restored;
		const count = removed.length;
		removed = [];
		announce(`${count} ${count === 1 ? 'page' : 'pages'} restored.`);
	}

	async function save() {
		if (!source || busy || entries.length === 0) return;
		busy = true;
		error = '';
		result = null;
		try {
			result = await writePageArrangement(
				source,
				source.name,
				entries.map((entry) => ({ page: entry.page, rotation: entry.rotation })),
				`${baseName(source.name)} — edited`
			);
			announce(`Saved ${entries.length} ${entries.length === 1 ? 'page' : 'pages'} as one PDF.`);
		} catch (cause) {
			error = cause instanceof Error ? cause.message : 'The arranged PDF could not be written.';
		} finally {
			busy = false;
		}
	}

	function download() {
		if (!result || !source) return;
		downloadBlob(result, `${baseName(source.name) || 'document'}-edited.pdf`);
	}

	onMount(() => {
		const unregister = registerIntake((files) => openDocument(files));
		return () => {
			unregister();
			void session?.close().catch(() => {});
		};
	});
</script>

<svelte:head>
	<title>PDF page editor — reorder, rotate and delete pages</title>
	<meta
		name="description"
		content="Open a PDF and rearrange its pages in this tab: drag to reorder, rotate, duplicate or delete pages, then save one PDF. Nothing is uploaded."
	/>
	<link rel="canonical" href={canonicalUrl} />
	<meta property="og:type" content="website" />
	<meta property="og:site_name" content="Converty" />
	<meta property="og:title" content="PDF page editor — reorder, rotate and delete pages" />
	<meta
		property="og:description"
		content="Open a PDF and rearrange its pages in this tab: drag to reorder, rotate, duplicate or delete pages, then save one PDF. Nothing is uploaded."
	/>
	<meta property="og:url" content={canonicalUrl} />
	<meta name="twitter:card" content="summary" />
</svelte:head>

<Nav />

<main id="main" class="mx-auto max-w-[1200px] px-5 py-8 md:px-6 md:py-12 lg:px-8">
	<nav aria-label="Breadcrumb" class="t-body-sm">
		<a href={resolve('/')} class="inline-flex items-center gap-1.5 text-body hover:text-ink">
			<span aria-hidden="true">&larr;</span> All converters
		</a>
	</nav>

	<header class="mt-4">
		<div class="flex flex-wrap items-center gap-2">
			<span
				class="flex h-9 w-9 items-center justify-center rounded-[var(--radius-md)] bg-bone text-ink"
			>
				<Icon name="pdf" size={19} />
			</span>
			<FidelityBadge fidelity="good" label="Pages copied" />
			<span class="badge badge-neutral">100% local</span>
		</div>

		<h1 class="t-display-lg mt-4 text-ink">PDF page editor</h1>
		<p class="t-body-lg mt-2 max-w-[760px] text-body">
			Open one PDF, then put its pages in the order you want. Drag a card or use its arrow buttons,
			rotate it a quarter turn at a time, duplicate it, or delete it. The grid is the output.
		</p>
	</header>

	<p class="t-body-sm mt-5 flex flex-wrap items-center gap-x-2 gap-y-1 text-mute">
		<span class="font-semibold text-ink">1</span> Open a PDF
		<span aria-hidden="true">&rarr;</span>
		<span class="font-semibold text-ink">2</span> Arrange pages
		<span aria-hidden="true">&rarr;</span>
		<span class="font-semibold text-ink">3</span> Save one PDF
	</p>

	<div class="mt-6 grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_340px]">
		<section class="card p-5 md:p-6" aria-labelledby="pages-heading">
			<div class="flex flex-wrap items-center justify-between gap-x-4 gap-y-1">
				<h2 id="pages-heading" class="t-heading-md text-ink">Your pages</h2>
				{#if source}
					<p class="t-body-sm tabular text-mute">
						{pageCount}
						{pageCount === 1 ? 'page' : 'pages'}
						{#if removed.length > 0}
							&middot; {removed.length} removed
						{/if}
					</p>
				{/if}
			</div>

			<div class="mt-4">
				<DropZone
					accept=".pdf,application/pdf"
					acceptedLabel=".pdf"
					disabled={opening || busy}
					pdfLimit={true}
					onfiles={async (files) => {
						await openDocument(files);
					}}
				/>
			</div>

			{#if source}
				<p class="t-body-sm mt-2 text-mute">
					Editing {source.name} &middot; {formatBytes(source.size)}. Opening another PDF replaces
					it.
				</p>
			{/if}

			{#if error}
				<div class="alert alert-danger mt-4" role="alert">
					<span class="mt-0.5 shrink-0 text-ink" aria-hidden="true"
						><Icon name="alert" size={18} /></span
					>
					<p>{error}</p>
				</div>
			{/if}

			<p class="sr-only" role="status" aria-live="polite">{status}</p>

			{#if opening}
				<div class="alert alert-info mt-4">
					<span class="mt-0.5 shrink-0 text-ink" aria-hidden="true"
						><Icon name="spark" size={18} /></span
					>
					<p>Reading the document…</p>
				</div>
			{/if}

			{#if entries.length > 0}
				<div
					class="mt-5 flex flex-col items-stretch gap-2 border-t border-line pt-5 sm:flex-row sm:flex-wrap sm:items-center"
				>
					<button type="button" class="btn btn-primary" data-save disabled={busy} onclick={save}>
						<Icon name="download" size={18} />
						{busy ? 'Saving…' : 'Save PDF'}
					</button>
					{#if removed.length > 0}
						<button type="button" class="btn btn-secondary" onclick={restore}>
							Restore {removed.length} removed {removed.length === 1 ? 'page' : 'pages'}
						</button>
					{/if}
					{#if changed}
						<p class="t-body-sm text-mute">Order and rotation are applied when you save.</p>
					{/if}
				</div>

				<ol
					class="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-4"
					aria-label="Pages in output order"
				>
					{#each entries as entry, index (entry.key)}
						<li
							class="rounded-[var(--radius-md)] border border-line p-2 transition"
							class:border-primary={dropTarget === index}
							class:opacity-60={dragIndex === index}
							data-page={entry.page}
							draggable={!busy}
							ondragstart={(event) => {
								dragIndex = index;
								event.dataTransfer?.setData('text/plain', String(index));
								if (event.dataTransfer) event.dataTransfer.effectAllowed = 'move';
							}}
							ondragend={() => {
								dragIndex = -1;
								dropTarget = -1;
							}}
							ondragover={(event) => {
								event.preventDefault();
								dropTarget = index;
							}}
							ondragleave={() => {
								if (dropTarget === index) dropTarget = -1;
							}}
							ondrop={(event) => {
								event.preventDefault();
								dropTarget = -1;
								const from = Number(event.dataTransfer?.getData('text/plain'));
								dragIndex = -1;
								if (Number.isInteger(from)) move(from, index);
							}}
						>
							<div class="flex items-center justify-between gap-2 px-1 pb-2">
								<span class="t-caption tabular font-semibold text-ink">Page {index + 1}</span>
								<span class="t-caption tabular text-mute">
									{#if entry.page !== index}
										from {entry.page + 1}
										{#if entry.rotation !== 0}&middot;{/if}
									{/if}
									{#if entry.rotation !== 0}
										{entry.rotation === 270 ? '−90' : `+${entry.rotation}`}°
									{/if}
								</span>
							</div>

							<PageThumb
								page={entry.page}
								label="Page {entry.page + 1} of the opened PDF"
								rotation={entry.rotation}
								request={requestRender}
							/>

							<div class="mt-2 flex flex-wrap items-center justify-center gap-0.5">
								<button
									type="button"
									class="btn btn-ghost btn-icon"
									disabled={busy || index === 0}
									aria-label="Move page {index + 1} earlier"
									onclick={() => move(index, index - 1)}
								>
									<span aria-hidden="true">&uarr;</span>
								</button>
								<button
									type="button"
									class="btn btn-ghost btn-icon"
									disabled={busy || index === entries.length - 1}
									aria-label="Move page {index + 1} later"
									onclick={() => move(index, index + 1)}
								>
									<span aria-hidden="true">&darr;</span>
								</button>
								<button
									type="button"
									class="btn btn-ghost btn-icon"
									disabled={busy}
									aria-label="Rotate page {index + 1} left"
									onclick={() => rotate(index, -90)}
								>
									<span aria-hidden="true">&#8634;</span>
								</button>
								<button
									type="button"
									class="btn btn-ghost btn-icon"
									disabled={busy}
									aria-label="Rotate page {index + 1} right"
									onclick={() => rotate(index, 90)}
								>
									<span aria-hidden="true">&#8635;</span>
								</button>
								<button
									type="button"
									class="btn btn-ghost btn-icon"
									disabled={busy}
									aria-label="Duplicate page {index + 1}"
									onclick={() => duplicate(index)}
								>
									<span aria-hidden="true">&#10697;</span>
								</button>
								<button
									type="button"
									class="btn btn-ghost btn-icon"
									disabled={busy}
									aria-label="Delete page {index + 1}"
									onclick={() => remove(index)}
								>
									<Icon name="trash" size={17} />
								</button>
							</div>
						</li>
					{/each}
				</ol>

				<p class="t-caption mt-3 text-mute">
					Drag a card onto another to move it there, or use its arrow buttons. Every control is 44
					px, so the whole editor works from the keyboard.
				</p>
			{/if}

			{#if result}
				<div class="mt-4 rounded-[var(--radius-md)] border border-success/40 bg-bone p-4">
					<p class="t-subtitle text-ink">
						{pageCount}
						{pageCount === 1 ? 'page' : 'pages'} saved as one PDF
					</p>
					<p class="t-body-sm mt-0.5 text-mute">
						{formatBytes(result.size)} &middot; written in this tab, not uploaded
					</p>
					<button type="button" class="btn btn-primary btn-sm mt-3" onclick={download}>
						<Icon name="download" size={16} />
						Download edited PDF
					</button>
				</div>
			{/if}

			<p class="t-caption mt-4 flex items-center gap-1.5 text-mute">
				<Icon name="lock" size={14} />
				Pages are read and written in this tab. Nothing is uploaded.
			</p>
		</section>

		<aside class="card p-5">
			<h2 class="t-subtitle text-ink">Limits &amp; notes</h2>
			<p class="t-body-sm mt-2 text-body">
				Pages are copied into a new document without re-rendering, so text, images and links are
				exactly as they were.
			</p>
			<ul class="mt-3 space-y-2">
				{#each ['One document at a time. To combine several PDFs, use Merge PDF first.', `Rotation adds a quarter turn to the page's own rotation, so a page that already arrived sideways stays upright.`, 'Deleting every page is refused: a PDF needs at least one page.', 'Password-protected PDFs cannot be opened in the browser.'] as limitation}
					<li class="t-body-sm flex gap-2 text-body">
						<span class="mt-2 h-1 w-1 shrink-0 rounded-full bg-stone" aria-hidden="true"></span>
						{limitation}
					</li>
				{/each}
			</ul>
			<p class="t-caption mt-4 border-t border-line pt-3 text-mute">
				{LIMIT_LINE} &middot; {LIMITS.maxPdfPages} pages per PDF. These caps are enforced in this tab
				to stay within browser memory — they are not a server quota.
			</p>
		</aside>
	</div>
</main>

<Footer />
