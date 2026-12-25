<script lang="ts">
	import { resolve } from '$app/paths';
	import { onMount } from 'svelte';
	import Footer from '#lib/components/Footer.svelte';
	import FidelityBadge from '#lib/components/FidelityBadge.svelte';
	import Icon from '#lib/components/Icon.svelte';
	import Nav from '#lib/components/Nav.svelte';
	import UniversalDrop from '#lib/components/UniversalDrop.svelte';
	import type { IconName } from '#lib/components/icon-names';
	import { takeWaitingFiles } from '#lib/core/handoff.svelte';
	import { registerIntake } from '#lib/core/intake.svelte';
	import { LIMITS } from '#lib/core/limits';
	import { SITE_ORIGIN } from '#lib/core/site';
	import type { Fidelity } from '#lib/core/types';
	import { popularTools, TOOLS, type ToolCategory, type ToolDef } from '#lib/tools';
	import { DEV_EXTRA_PAGES, DEV_TOOLS } from '#lib/dev-tools';

	/** The drop zone owns detection; the page only needs to hand it files. */
	type UniversalDropApi = { handleFiles: (files: File[]) => Promise<void> };

	let universalDrop = $state<UniversalDropApi | null>(null);

	onMount(() => {
		// Files left over from a mixed drop resume here instead of being lost.
		const waiting = takeWaitingFiles();
		if (waiting.length > 0) void universalDrop?.handleFiles(waiting);

		// Drops anywhere on the home page go through the same router.
		return registerIntake((files) => universalDrop?.handleFiles(files));
	});

	/** A catalogue card that is a static page rather than a `TOOLS` entry. */
	type ExtraPage = {
		slug: string;
		name: string;
		tagline: string;
		icon: IconName;
		fidelity: Fidelity;
		fidelityTitle: string;
		actionLabel: string;
	};

	/** Developer pages with bespoke workbenches (outside the DEV_TOOLS manifest). */
	const devPages: ExtraPage[] = [
		...DEV_TOOLS.map((tool) => ({
			slug: tool.slug,
			name: tool.name,
			tagline: tool.tagline,
			icon: 'code' as IconName,
			fidelity: tool.fidelity,
			fidelityTitle: tool.fidelityTitle,
			actionLabel: 'Open tool'
		})),
		...DEV_EXTRA_PAGES.map((tool) => ({
			slug: tool.slug,
			name: tool.name,
			tagline: tool.tagline,
			icon: 'code' as IconName,
			fidelity: tool.fidelity,
			fidelityTitle: tool.fidelityTitle,
			actionLabel: 'Open tool'
		}))
	];

	/**
	 * The page editor is deliberately not a manifest tool: `TOOLS` drives the batch
	 * shell, and arranging pages of one document is a different page shape. It is
	 * still a destination, so the catalogue lists it with the documents.
	 */
	const extraPages: Record<ToolCategory, ExtraPage[]> = {
		audio: [],
		image: [],
		document: [
			{
				slug: 'pdf-editor',
				name: 'PDF page editor',
				tagline: 'Drag, rotate, duplicate and delete pages, then save one PDF.',
				icon: 'pdf',
				fidelity: 'good',
				fidelityTitle: 'Pages copied',
				actionLabel: 'Open editor'
			}
		],
		developer: devPages
	};

	/** Short, scannable shortcuts into the most-used developer workbenches. */
	const devQuickPicks: { slug: string; label: string }[] = [
		{ slug: 'json-formatter', label: 'JSON Formatter' },
		{ slug: 'json-yaml', label: 'JSON ↔ YAML' },
		{ slug: 'json-csv', label: 'JSON ↔ CSV' },
		{ slug: 'base64', label: 'Base64' },
		{ slug: 'jwt-decoder', label: 'JWT Decoder' },
		{ slug: 'hash-generator', label: 'Hash & HMAC' },
		{ slug: 'regex-tester', label: 'Regex Tester' }
	];

	const groups: {
		id: ToolCategory;
		label: string;
		blurb: string;
		tools: ToolDef[];
		extra: ExtraPage[];
	}[] = [
		{
			id: 'audio',
			label: 'Audio',
			blurb: 'MP3, WAV, MP4 and video audio',
			tools: TOOLS.filter((tool) => tool.category === 'audio'),
			extra: extraPages.audio
		},
		{
			id: 'image',
			label: 'Images',
			blurb: 'JPG, PNG, WebP, HEIC and PDF',
			tools: TOOLS.filter((tool) => tool.category === 'image'),
			extra: extraPages.image
		},
		{
			id: 'document',
			label: 'Documents',
			blurb: 'Word, Excel and PDF',
			tools: TOOLS.filter((tool) => tool.category === 'document'),
			extra: extraPages.document
		},
		{
			id: 'developer',
			label: 'Developer',
			blurb: 'JSON, YAML, CSV, TOML, encoding and web utilities',
			tools: [],
			extra: extraPages.developer
		}
	];

	const popular = popularTools(TOOLS);

	const steps: { icon: IconName; title: string; body: string }[] = [
		{
			icon: 'spark',
			title: 'Pick a tool',
			body: 'Convert audio, images, Word, Excel and PDF — or format JSON, YAML, CSV and TOML.'
		},
		{
			icon: 'upload',
			title: 'Drop files or paste text',
			body: 'Files stay in this tab and developer tools run on what you type. Nothing is sent anywhere.'
		},
		{
			icon: 'download',
			title: 'Run, then copy or download',
			body: 'Save converted files as a batch or one by one, copy dev output, or chain a result into the next tool.'
		}
	];

	const privacyPoints: { icon: IconName; title: string; body: string }[] = [
		{
			icon: 'shield',
			title: 'No upload, by construction',
			body: 'There is no server endpoint that accepts a file. Converters and developer tools run on your own CPU.'
		},
		{
			icon: 'lock',
			title: 'No account, no email',
			body: 'Open the page and work. No sign-up, no tracking cookie. Your theme and per-tool options are kept in this browser’s local storage; files and pasted text never are.'
		},
		{
			icon: 'spark',
			title: 'Everything runs in this tab',
			body: 'Files and text are processed in your browser. Keep the tab open until a job finishes.'
		},
		{
			icon: 'file',
			title: 'Why there are size caps',
			body: `Each file is capped at ${LIMITS.maxFileBytes / 1024 / 1024} MB and each batch at ${LIMITS.maxTotalBytes / 1024 / 1024} MB of input. These caps keep the tab inside its memory budget on your device; they are not a server quota. A bigger file may work on a stronger machine, but is refused here rather than crashing the tab.`
		}
	];

	/** Canonical and og:url share one value: the base-prefixed site root. */
	const canonicalUrl = (() => {
		const root = resolve('/');
		return `${SITE_ORIGIN}${root.endsWith('/') ? root : `${root}/`}`;
	})();

	const faqs: { q: string; a: string }[] = [
		{
			q: 'Are my files uploaded?',
			a: 'No. This site is a set of static files. When you pick a file or paste text into a developer tool, the browser processes it locally in the tab. Open DevTools → Network while converting or formatting: the only requests are for the page’s own scripts, fonts and worker files.'
		},
		{
			q: 'What developer tools are available?',
			a: 'Thirteen local tools: JSON Formatter, YAML Formatter, JSON ↔ YAML, JSON ↔ CSV, TOML ↔ JSON / YAML, Base64, URL & Query String Parser, JWT Decoder, Hash & HMAC Generator, UUID & ULID Generator, JSON → TypeScript & Schema, JSON / YAML Diff and Regex Tester. They run in the same tab and never send your data.'
		},
		{
			q: 'Why isn’t PDF → Word perfect?',
			a: 'PDF text is placed at coordinates, not stored as editable paragraphs. Conversion rebuilds paragraphs and some aligned tables; reading order, images and fonts can differ.'
		},
		{
			q: 'Can it convert scanned PDFs?',
			a: 'Not yet. A scan is an image with no text layer, so there is nothing to extract without OCR. The tool detects this and tells you instead of producing an empty document.'
		},
		{
			q: 'Is it actually free?',
			a: 'Yes. No account, no watermark, no “upgrade to download”. There are no ads and no trackers on the tool pages either.'
		},
		{
			q: 'What about .doc and .xls files?',
			a: 'Only the modern formats are supported. Open the file in Word or Excel and use Save As to create a .docx or .xlsx, then drop that in.'
		},
		{
			q: 'How many files can I convert together?',
			a: `There is no file-count cap. Each file is capped at ${LIMITS.maxFileBytes / 1024 / 1024} MB and each batch at ${LIMITS.maxTotalBytes / 1024 / 1024} MB of input. Those numbers are client-side caps that keep the tab within browser memory, not a server quota, so they apply the same on every device. Light conversions run up to two at a time on a capable desktop; heavy pipelines run alone. Decoded data can need several times the input size.`
		}
	];
</script>

<svelte:head>
	<title>Converty — file converters and developer tools in your browser</title>
	<meta
		name="description"
		content="Convert audio, PDF, Word, Excel and images — and format JSON, YAML, CSV and TOML, decode JWTs and hash text — in your browser. No uploads, no account."
	/>
	<link rel="canonical" href={canonicalUrl} />
	<meta property="og:type" content="website" />
	<meta property="og:site_name" content="Converty" />
	<meta
		property="og:title"
		content="Converty — file converters and developer tools in your browser"
	/>
	<meta
		property="og:description"
		content="Convert audio, PDF, Word, Excel and images — and format JSON, YAML, CSV and TOML, decode JWTs and hash text — in your browser. No uploads, no account."
	/>
	<meta property="og:url" content={canonicalUrl} />
	<meta name="twitter:card" content="summary" />
</svelte:head>

<Nav />

<main id="main">
	<section class="hero-glow border-b border-line">
		<div class="mx-auto max-w-[1200px] px-5 pb-14 pt-14 md:px-6 md:pb-20 md:pt-20 lg:px-8">
			<div class="grid gap-10 lg:grid-cols-[1.1fr_1fr] items-center">
				<div class="max-w-[620px]">
					<span class="badge badge-neutral">
						<span class="h-1.5 w-1.5 rounded-full bg-success" aria-hidden="true"></span>
						100% in your browser
					</span>

					<h1 class="t-display-xl mt-5 text-ink">
						Convert files and run dev tools without uploading.
					</h1>

					<p class="t-body-lg mt-4 max-w-[580px] text-body">
						Convert audio, PDF, Word, Excel and images, or format JSON, YAML, CSV and TOML and run
						local developer utilities — all in this tab. Nothing is uploaded.
					</p>

					<div class="mt-8 flex flex-wrap gap-3">
						<a href="#tools" class="btn btn-primary">
							Browse tools
							<Icon name="arrow-right" size={18} />
						</a>
						<a href="#how" class="btn btn-secondary">See how it works</a>
					</div>

					<ul class="t-body-sm mt-8 flex flex-wrap items-center gap-x-5 gap-y-2 text-body">
						<li class="flex items-center gap-1.5">
							<Icon name="check" size={16} /> Works offline once loaded
						</li>
						<li class="flex items-center gap-1.5">
							<Icon name="check" size={16} /> No account, no watermark
						</li>
					</ul>
				</div>

				<!-- Universal Drop Zone -->
				<div class="w-full">
					<UniversalDrop bind:this={universalDrop} />
				</div>
			</div>

			<!-- Popular conversions and developer quick picks -->
			<div class="mt-12 grid gap-6 border-t border-line/60 pt-8 md:grid-cols-2">
				<div>
					<p class="t-caption uppercase font-semibold tracking-wider text-mute mb-3">
						Popular conversions
					</p>
					<div class="flex flex-wrap gap-2">
						{#each popular as tool}
							<a
								href={`${resolve('/')}${tool.slug}`}
								class="btn btn-secondary btn-sm flex items-center gap-2"
							>
								<Icon name={tool.icon} size={16} />
								<span>{tool.name}</span>
							</a>
						{/each}
					</div>
				</div>
				<div>
					<p class="t-caption uppercase font-semibold tracking-wider text-mute mb-3">
						Developer quick picks
					</p>
					<div class="flex flex-wrap gap-2">
						{#each devQuickPicks as pick}
							<a
								href={`${resolve('/')}${pick.slug}`}
								class="btn btn-secondary btn-sm flex items-center gap-2"
							>
								<Icon name="code" size={16} />
								<span>{pick.label}</span>
							</a>
						{/each}
					</div>
				</div>
			</div>
		</div>
	</section>

	<section
		id="tools"
		class="mx-auto max-w-[1200px] scroll-mt-20 px-5 py-16 md:px-6 md:py-24 lg:px-8"
	>
		<div class="max-w-[620px]">
			<h2 class="t-display-lg text-ink">Pick a tool</h2>
			<p class="t-body-lg mt-2 text-body">
				Converters and developer tools each list supported formats and known limits before running.
			</p>
		</div>

		<div class="mt-8 space-y-10">
			{#each groups as group}
				{#if group.tools.length + group.extra.length > 0}
					<section aria-labelledby="group-{group.id}">
						<div class="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
							<h3 id="group-{group.id}" class="t-heading-md text-ink">{group.label}</h3>
							<p class="t-body-sm text-mute">{group.blurb}</p>
						</div>

						<ul class="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
							{#each group.tools as tool}
								<li>
									<a
										href={`${resolve('/')}${tool.slug}`}
										class="card flex h-full flex-col gap-4 p-6 transition hover:border-line-strong hover:shadow-[var(--shadow-2)]"
									>
										<div class="flex items-start justify-between gap-3">
											<span
												class="flex h-10 w-10 items-center justify-center rounded-[var(--radius-md)] bg-bone text-ink"
											>
												<Icon name={tool.icon} size={21} />
											</span>
											<FidelityBadge fidelity={tool.fidelity} />
										</div>

										<div>
											<h3 class="t-heading-md text-ink">{tool.name}</h3>
											<p class="t-body-md mt-1 text-body">{tool.tagline}</p>
										</div>

										<span
											class="t-body-sm mt-auto inline-flex items-center gap-1 font-semibold text-ink"
										>
											Open tool
											<Icon name="arrow-right" size={16} />
										</span>
									</a>
								</li>
							{/each}

							{#each group.extra as page}
								<li>
									<a
										href={`${resolve('/')}${page.slug}`}
										class="card flex h-full flex-col gap-4 p-6 transition hover:border-line-strong hover:shadow-[var(--shadow-2)]"
									>
										<div class="flex items-start justify-between gap-3">
											<span
												class="flex h-10 w-10 items-center justify-center rounded-[var(--radius-md)] bg-bone text-ink"
											>
												<Icon name={page.icon} size={21} />
											</span>
											<FidelityBadge fidelity={page.fidelity} label={page.fidelityTitle} />
										</div>

										<div>
											<h3 class="t-heading-md text-ink">{page.name}</h3>
											<p class="t-body-md mt-1 text-body">{page.tagline}</p>
										</div>

										<span
											class="t-body-sm mt-auto inline-flex items-center gap-1 font-semibold text-ink"
										>
											{page.actionLabel}
											<Icon name="arrow-right" size={16} />
										</span>
									</a>
								</li>
							{/each}
						</ul>
					</section>
				{/if}
			{/each}
		</div>
	</section>

	<section id="how" class="scroll-mt-20 border-y border-line bg-bone">
		<div class="mx-auto max-w-[1200px] px-5 py-16 md:px-6 md:py-24 lg:px-8">
			<h2 class="t-display-lg text-ink">Three steps, no sign-up</h2>
			<p class="t-body-lg mt-2 max-w-[560px] text-body">
				The page does the work. Your files stay where they are.
			</p>

			<ol class="mt-8 grid gap-4 md:grid-cols-3">
				{#each steps as step, index}
					<li class="card p-6">
						<div class="flex items-center gap-3">
							<span
								class="flex h-10 w-10 items-center justify-center rounded-[var(--radius-md)] bg-bone text-ink"
							>
								<Icon name={step.icon} size={20} />
							</span>
							<span class="t-caption tabular text-mute">STEP {index + 1}</span>
						</div>
						<h3 class="t-subtitle mt-4 text-ink">{step.title}</h3>
						<p class="t-body-md mt-1 text-body">{step.body}</p>
					</li>
				{/each}
			</ol>
		</div>
	</section>

	<section id="privacy" class="scroll-mt-20">
		<div class="mx-auto max-w-[1200px] px-5 py-16 md:px-6 md:py-24 lg:px-8">
			<div class="grid gap-10 lg:grid-cols-[1fr_1.1fr] lg:gap-16">
				<div>
					<span class="badge badge-neutral">Privacy by architecture</span>
					<h2 class="t-display-lg mt-4 text-ink">Files and text never leave this tab.</h2>
					<p class="t-body-lg mt-3 max-w-[480px] text-body">
						Converters and developer tools run in your browser. The page may load its own scripts,
						but your files and pasted text are never sent to a server.
					</p>

					<div class="card mt-6 p-5">
						<p class="t-body-sm font-semibold text-ink">Check it yourself</p>
						<p class="t-body-sm mt-1 text-body">
							Open DevTools → Network, then convert a file or run a dev tool. No request carries
							your document or text — only the page’s own scripts, fonts and worker files load.
						</p>
					</div>
				</div>

				<ul class="grid gap-3 sm:grid-cols-2">
					{#each privacyPoints as point}
						<li
							class="card p-5"
							id={point.icon === 'file' ? 'limits' : undefined}
							class:scroll-mt-24={point.icon === 'file'}
						>
							<span
								class="flex h-9 w-9 items-center justify-center rounded-[var(--radius-md)] bg-bone text-ink"
							>
								<Icon name={point.icon} size={18} />
							</span>
							<h3 class="t-subtitle mt-3 text-ink">{point.title}</h3>
							<p class="t-body-sm mt-1 text-body">{point.body}</p>
						</li>
					{/each}
				</ul>
			</div>
		</div>
	</section>

	<section id="faq" class="scroll-mt-20 border-t border-line bg-bone">
		<div class="mx-auto max-w-[800px] px-5 py-16 md:px-6 md:py-24 lg:px-8">
			<h2 class="t-display-lg text-center text-ink">Frequently asked questions</h2>
			<p class="t-body-lg mt-2 text-center text-body">
				How Converty runs in your browser and why it stays fast.
			</p>

			<dl class="mt-10 space-y-4">
				{#each faqs as faq}
					<div class="card p-6">
						<dt class="t-subtitle text-ink">{faq.q}</dt>
						<dd class="t-body-md mt-2 text-body">{faq.a}</dd>
					</div>
				{/each}
			</dl>
		</div>
	</section>
</main>

<Footer />
