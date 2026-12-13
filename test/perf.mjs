import { existsSync } from 'node:fs';
import { readdir, readFile, writeFile } from 'node:fs/promises';
import { cpus, loadavg } from 'node:os';
import { basename, join } from 'node:path';
import { chromium } from 'playwright-core';
import { startServer } from './serve.mjs';

process.env.TMPDIR = '/tmp';
const paths = (process.env.BASE_PATH ?? '/converty').replace(/\/+$/, '');
const PORT = 4176;
const BASE = `http://localhost:${PORT}${paths}`;
const FIXTURES = join(process.cwd(), 'test', 'fixtures');
const TOOL_DEFS = join(process.cwd(), 'src', 'lib', 'tools', 'defs');
const OUT_FILE = process.env.PERF_BASELINE ?? join(process.cwd(), 'test', 'perf-baseline.json');
const CHROME = process.env.CHROME_PATH ?? '/usr/bin/chromium-browser';

/**
 * One row per route in `TOOLS`, plus the PDF editor, which is a static page
 * rather than a manifest tool.
 *
 * A route that cannot be converted in this environment declares `skip` with the
 * reason instead of being left out: a tool with no row is a silent hole in the
 * gate, and the coverage check below turns that silence into a failure.
 */
const PIPELINES = [
	{
		slug: 'audio-converter',
		fixture: 'tone.wav',
		options: { format: 'mp3' },
		label: 'Audio (WAV→MP3)'
	},
	{
		slug: 'image-converter',
		fixture: 'photo.jpg',
		options: { format: 'webp' },
		label: 'Image (JPG→WebP)'
	},
	{ slug: 'word-to-pdf', fixture: 'letter.docx', options: {}, label: 'Word→PDF' },
	{ slug: 'excel-to-pdf', fixture: 'data.xlsx', options: {}, label: 'Excel→PDF' },
	{ slug: 'pdf-to-word', fixture: 'report.pdf', options: {}, label: 'PDF→Word' },
	{ slug: 'jpg-to-pdf', fixture: 'photo.jpg', options: {}, label: 'JPG→PDF' },
	{ slug: 'pdf-to-jpg', fixture: 'report.pdf', options: {}, label: 'PDF→JPG' },
	{ slug: 'mp4-to-mp3', fixture: 'clip.mp4', options: {}, label: 'MP4→MP3' },
	{ slug: 'mp3-converter', fixture: 'tone.wav', options: {}, label: 'MP3 converter' },
	{ slug: 'video-to-mp3', fixture: 'clip.mp4', options: {}, label: 'Video→MP3' },
	{
		slug: 'compress-image',
		fixture: 'noisy.jpg',
		options: { preset: 'balanced' },
		label: 'Compress image'
	},
	{
		slug: 'split-pdf',
		fixture: 'report.pdf',
		options: { mode: 'range', ranges: '1' },
		label: 'Split PDF'
	},
	{
		slug: 'merge-pdf',
		fixture: 'report.pdf',
		extraFixtures: ['scan.pdf'],
		options: {},
		label: 'Merge PDF'
	},
	{
		slug: 'watermark-pdf',
		fixture: 'report.pdf',
		options: { text: 'CONFIDENTIAL' },
		label: 'Watermark PDF'
	},
	{ slug: 'page-numbers-pdf', fixture: 'report.pdf', options: {}, label: 'Page numbers PDF' },
	{
		slug: 'header-footer-pdf',
		fixture: 'report.pdf',
		options: { left: 'Internal draft' },
		label: 'Header/footer PDF'
	},
	{ slug: 'image-to-pdf', fixture: 'pixel.png', options: { mode: 'combined' }, label: 'Image→PDF' },
	{
		slug: 'heic-to-jpg',
		fixture: 'photo.heic',
		options: {},
		label: 'HEIC→JPG'
	},
	{
		slug: 'pdf-editor',
		label: 'PDF editor',
		options: {},
		// The editor is a static page rather than a manifest tool, so no Convert
		// flow exists to time; it needs a thumbnail-grid harness of its own.
		skip: existsSync(join(process.cwd(), 'build', 'pdf-editor'))
			? 'a static page with no Convert flow — it needs its own thumbnail-grid harness'
			: 'the editor route does not exist in this build yet'
	}
];

const LABEL_WIDTH = Math.max(...PIPELINES.map((row) => row.label.length));

/**
 * A pipeline that regresses into an OOM needs hundreds of megabytes, not one.
 * Scaling the ceiling from the recorded peak keeps the gate about that class of
 * defect instead of policing megabytes, and the flat +8 MB covers a run that
 * samples a few megabytes higher than the one that recorded the baseline.
 */
function memoryCeilingMb(baselineMb) {
	return Math.round(Math.max(baselineMb * 1.5, baselineMb + 8));
}

/**
 * Rows recorded before the sampler measured a real peak — or added since the
 * last `--update` — have nothing to scale from. They still get an absolute
 * backstop: no tool here holds a fraction of a gigabyte on the main thread, so
 * anything past this is the OOM class the gate exists for, not a measurement
 * drift. It is a safety net for the gap until the next baseline, not a budget.
 */
const MEMORY_BACKSTOP_MB = 512;

function memoryLimitMb(baselineMb) {
	return baselineMb ? memoryCeilingMb(baselineMb) : MEMORY_BACKSTOP_MB;
}

function percentile(values, p) {
	if (values.length === 0) return 0;
	const sorted = [...values].sort((a, b) => a - b);
	const index = (p / 100) * (sorted.length - 1);
	const lower = Math.floor(index);
	const upper = Math.ceil(index);
	const weight = index - lower;
	return Math.round(sorted[lower] * (1 - weight) + sorted[upper] * weight);
}

/** Slugs come from the tool definitions, so a new tool cannot skip the gate. */
async function manifestSlugs() {
	const files = (await readdir(TOOL_DEFS)).filter((file) => file.endsWith('.ts'));
	const slugs = [];
	for (const file of files) {
		const source = await readFile(join(TOOL_DEFS, file), 'utf-8');
		const match = source.match(/slug:\s*'([a-z0-9-]+)'/);
		if (match) slugs.push(match[1]);
	}
	return slugs.sort();
}

/** Options are selects, text fields or sliders; a slider cannot be filled, only assigned. */
async function applyOptions(page, options) {
	for (const [key, value] of Object.entries(options)) {
		const selector = `#option-${key}`;
		const kind = await page.$eval(selector, (element) => {
			if (element.tagName === 'SELECT') return 'select';
			return element.getAttribute('type') === 'range' ? 'range' : 'text';
		});
		if (kind === 'select') {
			await page.selectOption(selector, value);
		} else if (kind === 'range') {
			await page.$eval(
				selector,
				(element, next) => {
					element.value = next;
					element.dispatchEvent(new Event('input', { bubbles: true }));
				},
				value
			);
		} else {
			await page.fill(selector, value);
		}
	}
}

async function addFixtures(page, fixturePaths) {
	await page.setInputFiles(
		'input[type=file]',
		fixturePaths.length === 1 ? fixturePaths[0] : fixturePaths
	);
}

/**
 * Waits for the batch to settle. Racing the failure badge matters: a tool that
 * cannot convert here would otherwise burn the full timeout before the row is
 * reported, and the reason would be a timeout instead of the real error.
 */
async function awaitConversion(page, timeout = 120_000) {
	const outcome = await Promise.race([
		page.waitForSelector('.alert-success', { timeout }).then(() => 'done'),
		page
			.locator('.badge-danger')
			.first()
			.waitFor({ state: 'visible', timeout })
			.then(() => 'error')
	]).catch(() => 'timeout');

	if (outcome === 'error') {
		const message = await page
			.locator('li')
			.filter({ has: page.locator('.badge-danger') })
			.first()
			.innerText()
			.catch(() => '');
		throw new Error(`conversion failed — ${message.replace(/\s+/g, ' ').trim().slice(0, 160)}`);
	}
	if (outcome === 'timeout') throw new Error(`no result after ${timeout} ms`);
}

const server = await startServer(PORT);
const browser = await chromium.launch({
	executablePath: CHROME,
	args: ['--no-sandbox', '--disable-dev-shm-usage', '--enable-precise-memory-info']
});

const results = {};
const regressions = [];
// More samples make the median resistant to one scheduling stall. A quiet host
// needs fewer; PERF_ITERATIONS exists so a slow CI runner can trade time for noise.
const ITERATIONS = Number(process.env.PERF_ITERATIONS ?? 5);
// `npm run test:perf` compares against the recorded baseline; --update records it.
const UPDATE = process.argv.includes('--update');
const previous =
	existsSync(OUT_FILE) && !UPDATE ? JSON.parse(await readFile(OUT_FILE, 'utf-8')) : null;
// A baseline older than this format is a flat map of pipelines with no calibration.
const previousPipelines = previous ? (previous.pipelines ?? previous) : null;
const previousCalibration = previous?.calibration_ms ?? null;

/**
 * A fixed CPU workload, timed in the same browser that runs the conversions.
 * Absolute times say nothing about other machines, so the comparison scales the
 * recorded baseline by how much slower or faster this host is than the one that
 * recorded it. The workload is independent of the app, so app changes cannot
 * move it.
 */
async function measureCalibration() {
	const page = await browser.newPage();
	await page.goto('about:blank');
	const median = await page.evaluate(() => {
		const runs = [];
		for (let run = 0; run < 5; run += 1) {
			const start = performance.now();
			let hash = 2166136261;
			// Sized for roughly 200 ms per run, so host jitter cannot swing the
			// factor the way a 25 ms sample did.
			for (let i = 0; i < 64_000_000; i += 1) {
				hash ^= i;
				hash = Math.imul(hash, 16777619);
			}
			let x = 0.25;
			for (let i = 0; i < 6_400_000; i += 1) x = Math.sqrt(x + 1) * 1.000001;
			runs.push(performance.now() - start);
			// Keep both results observable so neither loop can be optimised away.
			if (hash === 42 && x < 0) runs.pop();
		}
		runs.sort((a, b) => a - b);
		return Math.round(runs[Math.floor(runs.length / 2)]);
	});
	await page.close();
	return median;
}

try {
	const calibration = await measureCalibration();
	const override = Number(process.env.PERF_HARDWARE_FACTOR);
	const rawFactor =
		Number.isFinite(override) && override > 0
			? override
			: previousCalibration
				? calibration / previousCalibration
				: 1;
	// A wildly different factor means the machine changed shape (fewer cores,
	// emulation); clamp it so the gate stays meaningful instead of unbounded.
	const factor = Math.min(4, Math.max(0.33, rawFactor));
	// Scaling only ever widens the budget: a faster host still gets the plain 20%
	// band, while a slower one gets the same converted into its own speed.
	const budgetFactor = Math.max(1, factor);
	const allowance = 1 + 0.2 * budgetFactor;
	const longTaskLimit = Math.min(400, Math.round(200 * budgetFactor));

	if (previousCalibration) {
		console.log(
			`Machine calibration: ${calibration} ms (baseline ${previousCalibration} ms, ×${factor.toFixed(2)} vs reference)`
		);
	} else if (previous) {
		console.log(
			`Machine calibration: ${calibration} ms (baseline has no calibration, assuming this is the reference machine)`
		);
	} else {
		console.log(`Machine calibration: ${calibration} ms (no baseline yet, recording one)`);
	}

	const slugs = await manifestSlugs();
	const uncovered = slugs.filter((slug) => !PIPELINES.some((row) => row.slug === slug));
	if (uncovered.length > 0) {
		regressions.push(
			`coverage: ${uncovered.length} tool(s) have no perf row — ${uncovered.join(', ')}; add them to PIPELINES`
		);
	}

	console.log(`Running performance harness (${ITERATIONS} iterations per pipeline)...\n`);

	let measured = 0;
	let skipped = 0;

	for (const { slug, fixture, extraFixtures, options, label, skip } of PIPELINES) {
		if (skip) {
			skipped += 1;
			console.log(`  ${label.padEnd(LABEL_WIDTH)} | skipped: ${skip}`);
			continue;
		}

		const fixturePaths = [fixture, ...(extraFixtures ?? [])].map((name) => join(FIXTURES, name));
		const missing = fixturePaths.filter((path) => !existsSync(path));
		if (missing.length > 0) {
			skipped += 1;
			console.warn(
				`  ${label.padEnd(LABEL_WIDTH)} | skipped: fixture ${missing.map((path) => basename(path)).join(', ')} not found (run npm run fixtures)`
			);
			continue;
		}

		const wallClockRuns = [];
		const longTaskMaxRuns = [];
		const longTaskCountRuns = [];
		const peakMemoryRuns = [];
		let failure = null;

		for (let i = 0; i < ITERATIONS && failure === null; i++) {
			const context = await browser.newContext({ viewport: { width: 1280, height: 900 } });
			const page = await context.newPage();

			try {
				await page.addInitScript(() => {
					window.__longTasks = [];
					window.__heapPeak = 0;
					try {
						const observer = new PerformanceObserver((list) => {
							for (const entry of list.getEntries()) {
								window.__longTasks.push({
									duration: entry.duration,
									startTime: entry.startTime
								});
							}
						});
						observer.observe({ entryTypes: ['longtask'] });
					} catch {
						// Long-task observation is best-effort; older browsers lack the entry type.
					}
				});

				await page.goto(`${BASE}/${slug}`, { waitUntil: 'networkidle' });
				await page.waitForSelector('h1');

				await applyOptions(page, options);
				await addFixtures(page, fixturePaths);

				const button = page.getByRole('button', { name: /Convert \d+ file/ });
				await button.waitFor({ state: 'visible', timeout: 15_000 });
				await page.waitForFunction(
					() => !document.querySelector('button.btn-primary')?.hasAttribute('disabled')
				);

				// A fresh profile pays service-worker install and the first worker
				// bundle fetch on its first conversion. Warm that once, then measure a
				// reload so the numbers describe conversion cost rather than cold start.
				await button.click();
				await awaitConversion(page);
				await page.reload({ waitUntil: 'networkidle' });
				await page.waitForSelector('h1');
				await applyOptions(page, options);
				await addFixtures(page, fixturePaths);
				await button.waitFor({ state: 'visible', timeout: 15_000 });
				await page.waitForFunction(
					() => !document.querySelector('button.btn-primary')?.hasAttribute('disabled')
				);

				// The retained heap after the run says nothing about a pipeline that
				// allocates 400 MB and frees it, so sample across the whole conversion
				// and keep the peak. Worker isolates do not expose `performance.memory`
				// at all, so this is a main-thread heap ceiling: a worker OOM shows up
				// as a crash rather than a number. The baseline is recorded with the
				// same sampler, which is what makes the comparison meaningful.
				await page.evaluate(() => {
					window.__heapPeak = 0;
					window.__heapTimer = setInterval(() => {
						const used = performance.memory?.usedJSHeapSize ?? 0;
						if (used > window.__heapPeak) window.__heapPeak = used;
					}, 50);
				});

				// Measure conversion execution
				const startWallClock = Date.now();
				await button.click();
				await awaitConversion(page);
				const elapsed = Date.now() - startWallClock;
				wallClockRuns.push(elapsed);

				// Extract performance metrics
				const metrics = await page.evaluate(() => {
					clearInterval(window.__heapTimer);
					const tasks = window.__longTasks || [];
					const maxLongTask = tasks.length > 0 ? Math.max(...tasks.map((t) => t.duration)) : 0;
					const longTasksOver50 = tasks.filter((t) => t.duration >= 50).length;
					const longTasksOver200 = tasks.filter((t) => t.duration >= 200).length;
					const mem = performance.memory ? performance.memory.usedJSHeapSize : 0;
					return {
						maxLongTask: Math.round(maxLongTask),
						longTasksOver50,
						longTasksOver200,
						peakBytes: Math.max(mem, window.__heapPeak ?? 0)
					};
				});

				longTaskMaxRuns.push(metrics.maxLongTask);
				longTaskCountRuns.push(metrics.longTasksOver50);
				if (metrics.peakBytes > 0) {
					peakMemoryRuns.push(Math.round(metrics.peakBytes / (1024 * 1024)));
				}
			} catch (error) {
				// One tool that cannot convert must not take the whole table with it,
				// but it must not read as a pass either: it becomes a gate failure.
				failure =
					error instanceof Error
						? (error.message.split('\n')[0] ?? 'unknown error')
						: String(error);
			} finally {
				await context.close();
			}
		}

		if (failure !== null || wallClockRuns.length === 0) {
			results[slug] = { label, fixture, failed: failure ?? 'no completed iteration' };
			console.error(
				`  ${label.padEnd(LABEL_WIDTH)} | failed: ${failure ?? 'no completed iteration'}`
			);
			continue;
		}

		measured += 1;

		const p50 = percentile(wallClockRuns, 50);
		const p95 = percentile(wallClockRuns, 95);
		const maxLongTask = Math.max(...longTaskMaxRuns);
		const maxHeapMb = peakMemoryRuns.length > 0 ? Math.max(...peakMemoryRuns) : null;
		const baselineMb = previousPipelines?.[slug]?.peak_memory_mb;

		results[slug] = {
			label,
			fixture,
			p50_ms: p50,
			p95_ms: p95,
			max_long_task_ms: maxLongTask,
			long_tasks_count_p50: percentile(longTaskCountRuns, 50),
			peak_memory_mb: maxHeapMb
		};

		const memoryCell =
			maxHeapMb === null
				? 'n/a'
				: `${maxHeapMb} MB / ≤ ${memoryLimitMb(baselineMb)} MB${baselineMb ? '' : ' backstop'}`;

		console.log(
			`  ${label.padEnd(LABEL_WIDTH)} | wall p50: ${String(p50).padStart(5)}ms | wall p95: ${String(p95).padStart(5)}ms | max long task: ${String(maxLongTask).padStart(4)}ms | peak heap: ${memoryCell}`
		);
	}

	// Re-measure after the run. A host that gets busy mid-run stretches wall
	// times with no code change, so the p50 gate must not call that a regression.
	const calibrationEnd = await measureCalibration();
	const drift = calibrationEnd / calibration;
	const loadPerCore = loadavg()[0] / Math.max(1, cpus().length);
	const busy = drift > 1.4 || loadPerCore > 1.5;
	console.log(
		`\nEnvironment: load ${loadPerCore.toFixed(2)}/core, calibration drift ×${drift.toFixed(2)}` +
			(busy ? ' — host is oversubscribed, so p50 comparisons are skipped for this run' : '')
	);
	console.log(
		`Coverage: ${PIPELINES.length} rows for ${slugs.length} tools — ${measured} measured, ${skipped} skipped` +
			(uncovered.length > 0 ? ` (no row: ${uncovered.join(', ')})` : '')
	);

	// Acceptance gates: the median wall clock may not exceed the recorded median
	// by more than 20% once the baseline is scaled to this machine's measured
	// speed, no main-thread task may exceed 200 ms (scaled the same way, so a
	// slower runner is not punished for the same code), and the peak heap may not
	// exceed the ceiling derived from the recorded peak. p95 is reported but not
	// gated: over five samples it is still just the slowest run, which one host
	// stall moves arbitrarily.
	for (const [slug, row] of Object.entries(results)) {
		if (row.failed) {
			regressions.push(`${slug}: conversion did not complete — ${row.failed}`);
			continue;
		}
		if (row.max_long_task_ms > longTaskLimit) {
			regressions.push(
				`${slug}: main-thread task ${row.max_long_task_ms} ms > ${longTaskLimit} ms limit`
			);
		}
		const before = previousPipelines?.[slug];
		if (row.peak_memory_mb === null) {
			// `performance.memory` needs Chromium's precise-memory flag; if it
			// disappears the memory gate would silently pass on every row, so that
			// is a failure rather than a blank cell.
			regressions.push(
				`${slug}: peak_memory_mb was not measurable, so the memory gate could not run`
			);
		} else {
			const ceiling = memoryLimitMb(before?.peak_memory_mb);
			if (row.peak_memory_mb > ceiling) {
				regressions.push(
					`${slug}: peak_memory_mb ${row.peak_memory_mb} MB > ${ceiling} MB ceiling (${
						before?.peak_memory_mb
							? `baseline ${before.peak_memory_mb} MB`
							: 'no baseline, absolute backstop'
					})`
				);
			}
		}
		if (busy || !before?.p50_ms) continue;
		const limit = Math.round(before.p50_ms * allowance);
		if (row.p50_ms > limit) {
			regressions.push(
				`${slug}: p50_ms regressed ${Math.round(((row.p50_ms - before.p50_ms) / before.p50_ms) * 100)}% (${before.p50_ms} → ${row.p50_ms} ms, limit ${limit} ms at ×${factor.toFixed(2)} hardware)`
			);
		}
	}

	if (UPDATE || !previous) {
		// A row that failed or was skipped this run has no honest numbers, so the
		// recorded one is carried over instead of being replaced by a failure stub.
		const recorded = {};
		for (const { slug } of PIPELINES) {
			const row = results[slug];
			if (row && !row.failed) recorded[slug] = row;
			else if (previousPipelines?.[slug]) recorded[slug] = previousPipelines[slug];
		}
		await writeFile(
			OUT_FILE,
			JSON.stringify(
				{ calibration_ms: calibration, memory_sampler: 'peak-50ms', pipelines: recorded },
				null,
				2
			),
			'utf-8'
		);
		console.log(`\nBaseline recorded to ${OUT_FILE} (${Object.keys(recorded).length} rows)`);
	} else {
		console.log(
			`\nCompared against ${OUT_FILE} (allowance ${Math.round((allowance - 1) * 100)}% over baseline at ×${factor.toFixed(2)} hardware)`
		);
		console.log(
			`Memory ceiling: max(baseline × 1.5, baseline + 8 MB) over the peak sampled main-thread heap during the conversion; ${MEMORY_BACKSTOP_MB} MB absolute backstop for rows without a baseline.`
		);
	}

	if (regressions.length > 0) {
		console.error('\nPerformance gate failed:');
		for (const line of regressions) console.error(`  - ${line}`);
		process.exitCode = 1;
	} else {
		console.log(
			busy
				? 'Performance gate passed on the long-task and memory checks only (host was oversubscribed; re-run on an idle machine to compare p50).'
				: 'Performance gate passed (median within the hardware-scaled 20% allowance, no main-thread task over the scaled 200 ms limit, peak heap under the ceiling; p95 reported above).'
		);
	}
} finally {
	await browser.close();
	await new Promise((resolve) => server.close(resolve));
}
