<script lang="ts">
	import { goto } from '$app/navigation';
	import { resolve } from '$app/paths';
	import { tick } from 'svelte';
	import { TOOLS, type ToolCategory, type ToolDef } from '#lib/tools';
	import { DEV_TOOLS } from '#lib/dev-tools';
	import type { IconName } from './icon-names';
	import Icon from './Icon.svelte';

	interface Entry {
		slug: string;
		name: string;
		icon: IconName;
		category: ToolCategory;
		tagline: string;
		/** Lower-cased text the filter matches against. */
		haystack: string;
	}

	const CATEGORY_ORDER: ToolCategory[] = ['audio', 'image', 'document', 'developer'];
	const CATEGORY_LABEL: Record<ToolCategory, string> = {
		audio: 'Audio',
		image: 'Images',
		document: 'Documents',
		developer: 'Developer'
	};

	/**
	 * Destinations that are pages rather than manifest tools, so they never reach
	 * TOOLS: the editor's page shape is nothing like the batch shell.
	 */
	const EXTRA_ENTRIES: Entry[] = [
		{
			slug: 'pdf-editor',
			name: 'PDF editor',
			icon: 'pdf',
			category: 'document',
			tagline: 'Reorder, rotate and delete pages, then save one PDF.',
			haystack: 'pdf editor pages reorder rotate delete duplicate arrange organize thumbnails'
		},
		...DEV_TOOLS.map((tool) => ({
			slug: tool.slug,
			name: tool.name,
			icon: 'code' as IconName,
			category: 'developer' as ToolCategory,
			tagline: tool.tagline,
			haystack: [tool.name, tool.shortName, tool.slug, 'developer', ...tool.searchTerms]
				.join(' ')
				.toLowerCase()
		})),
		{
			slug: 'data-diff',
			name: 'JSON / YAML Diff',
			icon: 'code',
			category: 'developer',
			tagline: 'Compare two documents semantically, ignoring key order.',
			haystack: 'diff compare json yaml semantic delta developer'
		},
		{
			slug: 'regex-tester',
			name: 'Regex Tester',
			icon: 'code',
			category: 'developer',
			tagline: 'Test regexes with match highlights and a ReDoS timeout guard.',
			haystack: 'regex regexp pattern match capture group redos developer'
		}
	];

	function toEntry(tool: ToolDef): Entry {
		return {
			slug: tool.slug,
			name: tool.name,
			icon: tool.icon,
			category: tool.category,
			tagline: tool.tagline,
			// Input extensions are the words people type: "heic", "pdf", "mp4".
			haystack: [
				tool.name,
				tool.shortName,
				tool.slug,
				tool.category,
				tool.output.label,
				tool.output.ext,
				...tool.input.extensions
			]
				.join(' ')
				.toLowerCase()
		};
	}

	const entries: Entry[] = [
		...TOOLS.map(toEntry),
		...EXTRA_ENTRIES.filter((extra) => !TOOLS.some((tool) => tool.slug === extra.slug))
	];

	const base = resolve('/');
	const optionId = (slug: string) => `tool-switcher-option-${slug}`;

	let open = $state(false);
	let query = $state('');
	let activeIndex = $state(0);
	let triggerEl = $state<HTMLButtonElement | null>(null);
	let inputEl = $state<HTMLInputElement | null>(null);
	let panelEl = $state<HTMLDivElement | null>(null);

	const filtered = $derived.by(() => {
		const tokens = query.toLowerCase().split(/\s+/).filter(Boolean);
		if (tokens.length === 0) return entries;
		return entries.filter((entry) => tokens.every((token) => entry.haystack.includes(token)));
	});

	const groups = $derived(
		CATEGORY_ORDER.map((category) => ({
			category,
			label: CATEGORY_LABEL[category],
			entries: filtered.filter((entry) => entry.category === category)
		})).filter((group) => group.entries.length > 0)
	);

	/** Visual order, which is also keyboard order. */
	const flat = $derived(groups.flatMap((group) => group.entries));
	const activeEntry = $derived(
		flat.length === 0 ? undefined : flat[Math.min(activeIndex, flat.length - 1)]
	);

	function openPanel() {
		open = true;
		query = '';
		activeIndex = 0;
		void tick().then(() => inputEl?.focus());
	}

	function closePanel(restoreFocus = true) {
		open = false;
		query = '';
		activeIndex = 0;
		if (restoreFocus) triggerEl?.focus();
	}

	function toggle() {
		if (open) closePanel();
		else openPanel();
	}

	function openEntry(entry: Entry) {
		closePanel(false);
		void goto(`${base}${entry.slug}`);
	}

	function move(delta: number) {
		if (flat.length === 0) return;
		activeIndex = Math.min(flat.length - 1, Math.max(0, activeIndex + delta));
		void tick().then(() => {
			const entry = flat[activeIndex];
			if (entry)
				document.getElementById(optionId(entry.slug))?.scrollIntoView({ block: 'nearest' });
		});
	}

	function onKeyDown(event: KeyboardEvent) {
		if (event.key === 'ArrowDown') {
			event.preventDefault();
			move(1);
		} else if (event.key === 'ArrowUp') {
			event.preventDefault();
			move(-1);
		} else if (event.key === 'Enter') {
			event.preventDefault();
			if (activeEntry) openEntry(activeEntry);
		} else if (event.key === 'Escape') {
			event.preventDefault();
			closePanel();
		} else if (event.key === 'Tab') {
			// The panel is a popover, not a modal: Tab closes it and hands focus
			// back to the trigger so the next Tab continues from a known place.
			event.preventDefault();
			closePanel();
		}
	}

	$effect(() => {
		if (!open) return;
		function isInside(target: unknown): boolean {
			if (!(target instanceof Node)) return false;
			return Boolean(panelEl?.contains(target) || triggerEl?.contains(target));
		}
		function onPointerDown(event: Event) {
			if (isInside(event.target)) return;
			closePanel(false);
		}
		// Tab or a programmatic focus move out of the panel must not leave it open
		// with the keyboard focus somewhere else on the page.
		function onFocusIn(event: Event) {
			if (isInside(event.target)) return;
			closePanel(false);
		}
		document.addEventListener('pointerdown', onPointerDown, true);
		document.addEventListener('focusin', onFocusIn, true);
		return () => {
			document.removeEventListener('pointerdown', onPointerDown, true);
			document.removeEventListener('focusin', onFocusIn, true);
		};
	});
</script>

<div class="relative">
	<button
		type="button"
		class="btn btn-secondary btn-sm px-3"
		bind:this={triggerEl}
		aria-label="All tools"
		aria-haspopup="listbox"
		aria-expanded={open}
		aria-controls={open ? 'tool-switcher-panel' : undefined}
		onclick={toggle}
		onkeydown={(event) => {
			if (event.key === 'Escape' && open) {
				event.preventDefault();
				closePanel();
			}
		}}
	>
		<Icon name="grid" size={18} />
		<span class="whitespace-nowrap">All tools</span>
	</button>

	{#if open}
		<div
			id="tool-switcher-panel"
			class="card fixed inset-x-3 top-[68px] z-50 overflow-hidden sm:absolute sm:inset-x-auto sm:right-0 sm:top-full sm:mt-2 sm:w-[26rem]"
			bind:this={panelEl}
		>
			<div class="border-b border-line p-3">
				<label class="sr-only" for="tool-switcher-input">Search tools</label>
				<input
					id="tool-switcher-input"
					class="input"
					type="text"
					role="combobox"
					placeholder="Search tools — try heic or pdf"
					autocomplete="off"
					spellcheck="false"
					aria-expanded={true}
					aria-controls="tool-switcher-listbox"
					aria-autocomplete="list"
					aria-activedescendant={activeEntry ? optionId(activeEntry.slug) : undefined}
					bind:this={inputEl}
					bind:value={query}
					oninput={() => (activeIndex = 0)}
					onkeydown={onKeyDown}
				/>
			</div>

			<div
				id="tool-switcher-listbox"
				role="listbox"
				aria-label="Tools"
				class="max-h-[min(70vh,26rem)] overflow-y-auto p-2"
			>
				{#each groups as group (group.category)}
					<div role="group" aria-label={group.label}>
						<p
							class="t-caption px-2 pb-1 pt-2 font-semibold uppercase tracking-wider text-stone"
							aria-hidden="true"
						>
							{group.label}
						</p>
						{#each group.entries as entry (entry.slug)}
							{@const selected = activeEntry?.slug === entry.slug}
							<a
								id={optionId(entry.slug)}
								role="option"
								href={`${base}${entry.slug}`}
								aria-selected={selected}
								tabindex="-1"
								class="flex min-h-11 items-center gap-3 rounded-[var(--radius-md)] px-2 py-2 {selected
									? 'bg-deep'
									: 'hover:bg-deep'}"
								onclick={(event) => {
									// Modified clicks keep the browser's own behaviour so an entry
									// can still be opened in a new tab.
									if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) {
										open = false;
										return;
									}
									event.preventDefault();
									openEntry(entry);
								}}
							>
								<Icon name={entry.icon} size={18} />
								<span class="min-w-0 flex-1">
									<span class="block truncate t-body-md font-semibold text-ink">{entry.name}</span>
									<span class="block truncate t-caption text-ash">{entry.tagline}</span>
								</span>
							</a>
						{/each}
					</div>
				{/each}
			</div>

			<p class="px-4 pb-4 t-body-sm text-body" role="status" hidden={flat.length > 0}>
				No tool matches “{query}”.
			</p>
		</div>
	{/if}
</div>
