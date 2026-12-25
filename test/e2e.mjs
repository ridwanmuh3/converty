import { existsSync } from 'node:fs';
import { copyFile, mkdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { chromium } from 'playwright-core';
import { getDocument, OPS } from 'pdfjs-dist/legacy/build/pdf.mjs';
import { unzipSync } from 'fflate';
import { startServer } from './serve.mjs';

process.env.TMPDIR = '/tmp';
const paths = (process.env.BASE_PATH ?? '/converty').replace(/\/+$/, '');
const BASE = `http://localhost:4173${paths}`;
const FIXTURES = join(process.cwd(), 'test', 'fixtures');
const OUT = join(process.cwd(), 'test', 'out');
const CHROME = process.env.CHROME_PATH ?? '/usr/bin/chromium-browser';
/** PDF user units per millimetre, so image rectangles can be read in layout units. */
const MM_PT = 72 / 25.4;

await mkdir(OUT, { recursive: true });

const results = [];
const check = (name, condition, detail = '') => {
	results.push({ name, ok: Boolean(condition), detail });
	if (!condition) console.log(`FAIL  ${name} ${detail}`);
	else console.log(`ok    ${name}`);
};

const signature = async (path, length = 12) =>
	(await readFile(path)).subarray(0, length).toString('latin1');

/** MPEG audio bitrate tables; layer III indexes differ for MPEG-2/2.5 and MPEG-1. */
const MPEG_BITRATES = {
	1: [0, 32, 40, 48, 56, 64, 80, 96, 112, 128, 160, 192, 224, 256, 320],
	2: [0, 8, 16, 24, 32, 40, 48, 56, 64, 80, 96, 112, 128, 144, 160]
};
const MPEG_RATES = {
	3: [44_100, 48_000, 32_000],
	2: [22_050, 24_000, 16_000],
	0: [11_025, 12_000, 8_000]
};

/** Reads the first valid MPEG audio frame header, so a test reads the real bitrate. */
async function mp3Header(path) {
	const bytes = await readFile(path);
	let start = 0;
	if (bytes.toString('ascii', 0, 3) === 'ID3') {
		start = 10 + ((bytes[6] << 21) | (bytes[7] << 14) | (bytes[8] << 7) | bytes[9]);
	}
	for (let i = Math.max(0, start); i < bytes.length - 4; i += 1) {
		if (bytes[i] !== 0xff || (bytes[i + 1] & 0xe0) !== 0xe0) continue;
		const version = (bytes[i + 1] >> 3) & 0x03;
		const layer = (bytes[i + 1] >> 1) & 0x03;
		if (layer !== 1) continue;
		const table = version === 3 ? MPEG_BITRATES[1] : MPEG_BITRATES[2];
		const kbps = table[(bytes[i + 2] >> 4) & 0x0f];
		if (kbps) {
			return {
				kbps,
				version,
				offset: i,
				sampleRate: MPEG_RATES[version]?.[(bytes[i + 2] >> 2) & 0x03] ?? 0
			};
		}
	}
	return null;
}

/** Peak amplitude of an audio file, decoded by the same browser that produced it. */
const audioPeak = async (path) =>
	page.evaluate(
		async (base64) => {
			const bytes = Uint8Array.from(atob(base64), (character) => character.charCodeAt(0));
			const buffer = await new OfflineAudioContext(2, 1, 44_100).decodeAudioData(bytes.buffer);
			let peak = 0;
			for (let channel = 0; channel < buffer.numberOfChannels; channel += 1) {
				const data = buffer.getChannelData(channel);
				for (let i = 0; i < data.length; i += 1) peak = Math.max(peak, Math.abs(data[i]));
			}
			return { peak, channels: buffer.numberOfChannels, duration: buffer.duration };
		},
		(await readFile(path)).toString('base64')
	);

/**
 * Duration and pitch of an audio file, read through the browser's own decoder.
 * Pitch comes from zero crossings over the steady middle of the signal, which is
 * enough to catch a track played at the wrong sample rate.
 */
const audioShape = async (path) =>
	page.evaluate(
		async (base64) => {
			const bytes = Uint8Array.from(atob(base64), (character) => character.charCodeAt(0));
			const buffer = await new OfflineAudioContext(2, 1, 48_000).decodeAudioData(bytes.buffer);
			const data = buffer.getChannelData(0);
			const from = Math.floor(data.length * 0.3);
			const to = Math.floor(data.length * 0.7);
			let crossings = 0;
			for (let i = from + 1; i < to; i += 1) {
				if (data[i - 1] < 0 !== data[i] < 0) crossings += 1;
			}
			return {
				duration: buffer.duration,
				hertz: Math.round(crossings / 2 / ((to - from) / buffer.sampleRate))
			};
		},
		(await readFile(path)).toString('base64')
	);

/** Pixel size of an image file, measured by the same decoder the app uses. */
const imageSize = async (path) =>
	page.evaluate(
		async (base64) => {
			const bytes = Uint8Array.from(atob(base64), (character) => character.charCodeAt(0));
			const bitmap = await createImageBitmap(new Blob([bytes]));
			const size = { width: bitmap.width, height: bitmap.height };
			bitmap.close();
			return size;
		},
		(await readFile(path)).toString('base64')
	);

/** Per-item detail: font sizes, positions and the page MediaBox, for fidelity checks. */
async function pdfDetail(path) {
	const loadingTask = getDocument({
		data: new Uint8Array(await readFile(path)),
		standardFontDataUrl: join(process.cwd(), 'node_modules/pdfjs-dist/standard_fonts/'),
		useSystemFonts: false,
		disableFontFace: true,
		verbosity: 0
	});
	const doc = await loadingTask.promise;
	const pages = [];
	for (let page = 1; page <= doc.numPages; page += 1) {
		const p = await doc.getPage(page);
		const viewport = p.getViewport({ scale: 1 });
		const content = await p.getTextContent();
		const items = content.items
			.filter((item) => 'str' in item && item.str)
			.map((item) => ({
				str: item.str,
				size: item.transform[3] || item.height,
				x: item.transform[4],
				y: item.transform[5]
			}));
		pages.push({ width: viewport.width, height: viewport.height, items });
		p.cleanup();
	}
	await loadingTask.destroy();
	return pages;
}

/**
 * Every image painted on a page, with the placement rectangle in millimetres
 * measured from the top-left corner of the MediaBox — the units the renderer
 * lays out in, so a regression reads as "drawn below the margin".
 */
async function pdfImages(path) {
	const data = new Uint8Array(await readFile(path));
	const loadingTask = getDocument({ data, verbosity: 0 });
	const doc = await loadingTask.promise;
	const PT_MM = 72 / 25.4;
	const names = Object.fromEntries(Object.entries(OPS).map(([name, code]) => [code, name]));
	const pages = [];
	for (let page = 1; page <= doc.numPages; page += 1) {
		const p = await doc.getPage(page);
		const view = p.getViewport({ scale: 1 });
		const operators = await p.getOperatorList();
		const images = [];
		let matrix = null;
		for (let i = 0; i < operators.fnArray.length; i += 1) {
			const name = names[operators.fnArray[i]];
			if (name === 'transform') matrix = operators.argsArray[i];
			else if (name === 'paintImageXObject' || name === 'paintJpegXObject') {
				// A PDF image matrix is [a, b, c, d, e, f]: e/f are the position and
				// a/d the width/height. Taking the first four values instead reads the
				// scale as coordinates, which put every image near the page bottom.
				const m = matrix ?? [1, 0, 0, 1, 0, 0];
				const [w, , , h, x, y] = [m[0], m[1], m[2], m[3], m[4], m[5]];
				images.push({
					name: operators.argsArray[i][0],
					xMm: x / PT_MM,
					// PDF y grows upward; the renderer's y grows downward.
					topMm: (view.height - (y + h)) / PT_MM,
					wMm: w / PT_MM,
					hMm: h / PT_MM
				});
			}
		}
		pages.push({ width: view.width, height: view.height, images });
		p.cleanup();
	}
	await loadingTask.destroy();
	return pages;
}

/** URLs reachable from a page's link annotations. */
async function pdfLinks(path) {
	const loadingTask = getDocument({ data: new Uint8Array(await readFile(path)), verbosity: 0 });
	const doc = await loadingTask.promise;
	const urls = [];
	for (let page = 1; page <= doc.numPages; page += 1) {
		for (const annotation of await (await doc.getPage(page)).getAnnotations()) {
			const url = 'url' in annotation ? annotation.url : undefined;
			if (url) urls.push(url);
		}
	}
	await loadingTask.destroy();
	return urls;
}

async function pdfText(path) {
	const loadingTask = getDocument({
		data: new Uint8Array(await readFile(path)),
		standardFontDataUrl: join(process.cwd(), 'node_modules/pdfjs-dist/standard_fonts/'),
		useSystemFonts: false,
		disableFontFace: true,
		verbosity: 0
	});
	const doc = await loadingTask.promise;
	let text = '';
	for (let page = 1; page <= doc.numPages; page += 1) {
		const content = await (await doc.getPage(page)).getTextContent();
		text += content.items.map((item) => ('str' in item ? item.str : '')).join(' ');
	}
	await loadingTask.destroy();
	// PDF text items arrive per token, including whitespace-only runs; collapse them
	// so content assertions are not sensitive to how the writer split a line.
	return text.replace(/\s+/g, ' ').trim();
}

/** Clockwise page rotation per page, read straight from the PDF's page objects. */
async function pdfRotation(path) {
	const { PDFDocument } = await import('pdf-lib');
	const doc = await PDFDocument.load(new Uint8Array(await readFile(path)));
	return doc.getPages().map((page) => page.getRotation().angle);
}

const server = await startServer(4173);
const browser = await chromium.launch({
	executablePath: CHROME,
	args: ['--no-sandbox', '--disable-dev-shm-usage']
});
const context = await browser.newContext({
	acceptDownloads: true,
	viewport: { width: 1280, height: 900 }
});

// Count worker construction so the suite can prove conversions left the UI thread.
await context.addInitScript(() => {
	window.__workerCount = 0;
	const Native = window.Worker;
	window.Worker = class extends Native {
		constructor(url, options) {
			super(url, options);
			window.__workerCount += 1;
		}
	};
});

// Record the MIME type of every Blob the app hands to a download or a preview,
// so a pipeline's declared output type is observable from the suite.
await context.addInitScript(() => {
	window.__blobTypes = [];
	const native = URL.createObjectURL;
	URL.createObjectURL = function (object) {
		if (object instanceof Blob) window.__blobTypes.push(object.type);
		return native.call(this, object);
	};
});

const consoleErrors = [];
const nonGetRequests = [];
const requestsWithBody = [];

const page = await context.newPage();
page.on('pageerror', (error) => consoleErrors.push(`pageerror: ${error.message}`));
page.on('console', (message) => {
	if (message.type() === 'error') consoleErrors.push(`console: ${message.text()}`);
});
page.on('request', (request) => {
	if (request.method() !== 'GET') nonGetRequests.push(`${request.method()} ${request.url()}`);
	if (request.postData()) requestsWithBody.push(`${request.method()} ${request.url()}`);
});

async function addFiles(files) {
	await page.setInputFiles('input[type=file]', files);
}

async function convert(slug, files, countLabel, optionValues = {}) {
	await page.goto(`${BASE}/${slug}`, { waitUntil: 'networkidle' });
	await page.waitForSelector('h1');
	for (const [key, value] of Object.entries(optionValues)) {
		const field = page.locator(`#option-${key}`);
		const tag = await field.evaluate((element) => element.tagName);
		if (tag === 'SELECT') await page.selectOption(`#option-${key}`, value);
		else await field.fill(value);
	}
	await addFiles(files);

	const button = page.getByRole('button', { name: new RegExp(`Convert ${countLabel}`) });
	await button.waitFor({ state: 'visible', timeout: 15_000 });
	await page.waitForFunction(
		() => !document.querySelector('button.btn-primary')?.hasAttribute('disabled')
	);
	await button.click();

	// The queue never auto-downloads; the user picks files individually or zips the batch.
	await page.waitForSelector('.alert-success', { timeout: 120_000 });
	const downloadButton = page.locator('button[aria-label^="Download "]').first();
	await downloadButton.waitFor({ state: 'visible', timeout: 30_000 });

	const downloadPromise = page.waitForEvent('download', { timeout: 30_000 });
	await downloadButton.click();
	const download = await downloadPromise;
	const target = join(OUT, `${slug}-${download.suggestedFilename()}`);
	await download.saveAs(target);
	return target;
}

/* ---------- 1. Image ---------- */
/* ---------- Audio: WAV, MP3 and MPEG audio ---------- */
{
	const mp3 = await convert('audio-converter', join(FIXTURES, 'tone.wav'), '1 file');
	const bytes = await readFile(mp3);
	check(
		'audio: WAV to MP3 has MPEG audio frames',
		mp3.endsWith('.mp3') && (bytes[0] === 0xff || bytes.toString('ascii', 0, 3) === 'ID3')
	);
	// Checked before the next navigation: the marker lives on this page instance.
	const mp3Path = await page.evaluate(() => window.__mp3EncodePath ?? 'none');
	check('perf: MP3 encoding ran in a worker', mp3Path === 'worker', mp3Path);
	const mpeg = join(OUT, 'tone.mpeg');
	await copyFile(mp3, mpeg);
	const wav = await convert('audio-converter', mpeg, '1 file', { format: 'wav' });
	const head = await readFile(wav);
	check(
		'audio: MPEG audio to WAV has PCM header',
		wav.endsWith('.wav') &&
			head.toString('ascii', 0, 4) === 'RIFF' &&
			head.toString('ascii', 8, 12) === 'WAVE' &&
			head.readUInt16LE(20) === 1
	);
	const again = await convert('audio-converter', mp3, '1 file', { format: 'wav' });
	check('audio: MP3 input decodes', (await signature(again, 4)) === 'RIFF');
	check(
		'audio: result shows a waveform',
		(await page.locator('svg[aria-label^="Waveform"]').count()) > 0
	);
}

/* ---------- Mobile file actions ---------- */
{
	await page.setViewportSize({ width: 320, height: 800 });
	await page.goto(`${BASE}/audio-converter`, { waitUntil: 'networkidle' });
	// The audio block above chose WAV; per-tool options are remembered across visits.
	await page.getByRole('button', { name: 'Customize' }).waitFor({ timeout: 15_000 });
	check('mobile: options start collapsed', (await page.locator('#option-format').count()) === 0);
	await page.getByRole('button', { name: 'Customize' }).click();
	check(
		'mobile: tool options persist across visits',
		(await page.locator('#option-format').inputValue()) === 'wav'
	);
	await page.getByRole('button', { name: 'Reset options' }).click();
	check(
		'mobile: reset options restores the default',
		(await page.locator('#option-format').inputValue()) === 'mp3'
	);
	await page.getByRole('button', { name: 'Hide options' }).click();
	check('mobile: options collapse again', (await page.locator('#option-format').count()) === 0);
	await addFiles(join(FIXTURES, 'tone.wav'));
	check(
		'mobile: queued file does not overflow',
		await page.evaluate(() => document.documentElement.scrollWidth === innerWidth)
	);
	await page.locator('button[data-convert]:visible').click();
	await page.locator('.alert-success').waitFor();
	check(
		'mobile: download label stays visible',
		await page.getByRole('button', { name: 'Download tone.mp3' }).getByText('Download').isVisible()
	);
	await page.waitForFunction(
		() => /\b\d+:\d{2}\b/.test(document.querySelector('section ul > li')?.innerText ?? ''),
		null,
		{ timeout: 10_000 }
	);
	check(
		'mobile: an audio result shows its duration',
		/\b\d+:\d{2}\b/.test(await page.locator('section ul > li').first().innerText())
	);
	check(
		'mobile: completed batch hides empty Convert action',
		(await page.locator('button.btn-primary').count()) === 0
	);
	check(
		'mobile: audio picker omits PDF limit',
		!(await page.locator('.dropzone').innerText()).includes('PDFs up to')
	);
	// Focus follows the result, without stealing focus mid-conversion.
	check(
		'mobile: focus moves to the result summary',
		await page.evaluate(() => document.activeElement?.classList.contains('alert-success') ?? false)
	);
	await page.setViewportSize({ width: 1280, height: 900 });
}

/* ---------- Audio bitrate and fold-down ---------- */
{
	// These cases convert the same tool repeatedly, so they cannot share the
	// suite-wide `convert()` path convention: a download that resolves late can
	// otherwise land on a path an earlier case still points at. Each conversion
	// here gets a unique file and its bytes are read once, immediately.
	let sequence = 0;
	const source = async (name, bytes) => {
		const path = join(OUT, `${sequence}-src-${name}`);
		await writeFile(path, bytes);
		return path;
	};
	const render = async (slug, file, optionValues) => {
		sequence += 1;
		const tag = String(sequence);
		await page.goto(`${BASE}/${slug}`, { waitUntil: 'networkidle' });
		await page.waitForSelector('h1');
		for (const [key, value] of Object.entries(optionValues)) {
			await page.selectOption(`#option-${key}`, value);
		}
		await addFiles(file);
		const button = page.getByRole('button', { name: /Convert 1 file/ });
		await button.waitFor({ state: 'visible', timeout: 15_000 });
		await page.waitForFunction(
			() => !document.querySelector('button.btn-primary')?.hasAttribute('disabled')
		);
		await button.click();
		await page.waitForSelector('.alert-success', { timeout: 120_000 });
		const downloadButton = page.locator('button[aria-label^="Download "]').first();
		await downloadButton.waitFor({ state: 'visible', timeout: 30_000 });
		const downloadPromise = page.waitForEvent('download', { timeout: 30_000 });
		await downloadButton.click();
		const download = await downloadPromise;
		const target = join(OUT, `bitrate-${tag}-${download.suggestedFilename()}`);
		await download.saveAs(target);
		return target;
	};
	const toneBytes = await readFile(join(FIXTURES, 'tone.wav'));

	// Every case states its bitrate explicitly, so nothing has to be reset first:
	// `render()` always sets the options it depends on.
	const resetOptions = async () => {
		await page.goto(`${BASE}/audio-converter`, { waitUntil: 'networkidle' });
		const button = page.getByRole('button', { name: 'Reset options' });
		if (await button.count()) await button.click();
	};

	// The default must stay 128 kbps: existing links, copy and baselines assume it.
	await resetOptions();
	const defaults = await render('audio-converter', await source('rate-default.wav', toneBytes), {
		format: 'mp3'
	});
	check(
		'audio: default output is still 128 kbps',
		(await mp3Header(defaults))?.kbps === 128,
		JSON.stringify(await mp3Header(defaults))
	);

	const low = await render('audio-converter', await source('rate-64.wav', toneBytes), {
		bitrate: '64',
		format: 'mp3'
	});
	check(
		'audio: the bitrate option reaches the encoder',
		(await mp3Header(low))?.kbps === 64,
		JSON.stringify(await mp3Header(low))
	);
	check(
		'audio: a lower bitrate makes a smaller file',
		(await readFile(low)).length < (await readFile(defaults)).length,
		`${(await readFile(low)).length} vs ${(await readFile(defaults)).length} bytes`
	);

	const high = await render('audio-converter', await source('rate-320.wav', toneBytes), {
		bitrate: '320',
		format: 'mp3'
	});
	check(
		'audio: a higher bitrate makes a larger file',
		(await readFile(high)).length > (await readFile(defaults)).length
	);
	check(
		'audio: the high bitrate is in the frame header',
		(await mp3Header(high))?.kbps === 320,
		JSON.stringify(await mp3Header(high))
	);
	check(
		'audio: frame sync still parses at every bitrate',
		(await Promise.all([defaults, low, high].map((path) => mp3Header(path)))).every(
			(header) => header !== null && header.offset >= 0
		)
	);

	// mp3-converter shares the option and the same worker path.
	const viaMp3Tool = await render('mp3-converter', join(FIXTURES, 'tone.wav'), { bitrate: '96' });
	check(
		'mp3-converter: the bitrate option is honoured',
		(await mp3Header(viaMp3Tool))?.kbps === 96,
		JSON.stringify(await mp3Header(viaMp3Tool))
	);

	// A stereo source with a silent left channel: reading channel 0 alone would
	// report a healthy file as silence.
	const rightOnly = await render('audio-converter', join(FIXTURES, 'tone-right-only.wav'), {
		format: 'mp3',
		bitrate: '128'
	});
	await page.waitForFunction(
		() => Boolean(document.querySelector('svg[aria-label^="Waveform"]')),
		null,
		{
			timeout: 10_000
		}
	);
	const waveform = await page.evaluate(() => {
		const svg = document.querySelector('svg[aria-label^="Waveform"]');
		return [...(svg?.querySelectorAll('rect') ?? [])].map((rect) =>
			Number(rect.getAttribute('height'))
		);
	});
	check(
		'audio: the waveform reads every channel, not just the left',
		waveform.length === 32 && Math.max(...waveform) > 1,
		`${waveform.length} peaks, max ${waveform.length ? Math.max(...waveform) : 0}`
	);
	check('audio: right-only audio is not silenced', (await audioPeak(rightOnly)).peak > 0.1);

	// A 5.1 source with energy only in the centre channel: planes 0 and 1 are
	// silent, so cherry-picking them used to produce a silent MP3.
	const surround = await render('audio-converter', join(FIXTURES, 'tone-51.wav'), {
		format: 'mp3',
		bitrate: '128'
	});
	const surroundPeak = await audioPeak(surround);
	check(
		'audio: a 5.1 source keeps its centre channel',
		surroundPeak.peak > 0.05,
		`peak ${surroundPeak.peak.toFixed(3)}`
	);

	// A 96 kHz source is beyond what the encoder accepts, so the header carries
	// 48 kHz and the PCM must be resampled to match. Without that the track plays
	// at half speed: 4 s of audio reported for a 2 s clip.
	const aboveCeiling = await render('audio-converter', join(FIXTURES, 'tone-96k.wav'), {
		format: 'mp3',
		bitrate: '128'
	});
	const ceilingShape = await audioShape(aboveCeiling);
	check(
		'audio: a 96 kHz source keeps its duration',
		Math.abs(ceilingShape.duration - 2) < 0.25,
		`${ceilingShape.duration.toFixed(2)}s`
	);
	check(
		'audio: a 96 kHz source keeps its pitch',
		Math.abs(ceilingShape.hertz - 440) <= 20,
		`${ceilingShape.hertz} Hz`
	);
	check(
		'audio: a 96 kHz source is encoded at the clamped 48 kHz',
		(await mp3Header(aboveCeiling))?.sampleRate === 48_000,
		String((await mp3Header(aboveCeiling))?.sampleRate)
	);

	// Resetting the tool must restore the default bitrate, not the last choice.
	// The button only exists while the stored options differ from the defaults,
	// so customise first and then assert the reset actually undoes it.
	await page.goto(`${BASE}/audio-converter`, { waitUntil: 'networkidle' });
	await page.selectOption('#option-bitrate', '320');
	const resetButton = page.getByRole('button', { name: 'Reset options' });
	await resetButton.waitFor({ state: 'visible', timeout: 10_000 });
	await resetButton.click();
	check(
		'audio: reset restores the default bitrate',
		(await page.locator('#option-bitrate').inputValue()) === '128',
		await page.locator('#option-bitrate').inputValue()
	);
}

/* ---------- Universal drop entry ---------- */
{
	const home = async () => {
		await page.goto(`${BASE}/`, { waitUntil: 'networkidle' });
	};
	const drop = async (files) => {
		await page.locator('.dropzone input[type=file]').setInputFiles(files);
	};
	const waitForSlug = (slug) =>
		page.waitForFunction((value) => location.pathname.replace(/\/$/, '').endsWith(value), slug, {
			timeout: 15_000
		});
	const queuedCount = () => page.locator('section ul > li').count();

	// An image has several real outputs (PNG, JPEG, WebP, PDF), so it asks once.
	await home();
	await drop(join(FIXTURES, 'pixel.png'));
	await page.getByRole('dialog').waitFor({ timeout: 15_000 });
	check(
		'universal: an image offers every output',
		(await page.getByRole('button', { name: /Convert to PNG/ }).count()) === 1 &&
			(await page.getByRole('button', { name: /Convert to JPEG/ }).count()) === 1 &&
			(await page.getByRole('button', { name: /Convert to WebP/ }).count()) === 1 &&
			(await page.getByRole('button', { name: /Convert to PDF/ }).count()) === 1
	);
	await page.getByRole('button', { name: /Convert to PNG/ }).click();
	await waitForSlug('/image-converter');
	await page.locator('section ul > li').first().waitFor({ timeout: 15_000 });
	check('universal: choosing PNG opens the image tool', page.url().includes('/image-converter'));
	check('universal: the file lands queued', (await queuedCount()) === 1);
	check(
		'universal: the drop never auto-starts',
		(await page.locator('.alert-success').count()) === 0 &&
			(await page.getByRole('button', { name: /^Convert/ }).count()) === 1
	);
	check(
		'universal: Convert has focus',
		await page.evaluate(() => document.activeElement?.textContent?.includes('Convert') ?? false)
	);

	// A single image choosing PDF must convert, not fail at the combine step.
	await home();
	await drop(join(FIXTURES, 'pixel.png'));
	await page.getByRole('dialog').waitFor({ timeout: 15_000 });
	await page.getByRole('button', { name: /Convert to PDF/ }).click();
	await waitForSlug('/image-to-pdf');
	await page.locator('section ul > li').first().waitFor({ timeout: 15_000 });
	await page.getByRole('button', { name: /^Convert 1 file/ }).click();
	await page.waitForSelector('.alert-success', { timeout: 120_000 });
	const combinedDownload = page.getByRole('button', { name: /^Download .+\.pdf$/ });
	await combinedDownload.waitFor({ state: 'visible', timeout: 60_000 }).catch(() => {});
	const heroDangerCount = await page.locator('.alert-danger').count();
	const heroDownloadCount = await combinedDownload.count();
	check(
		'universal: a single image can become a PDF',
		heroDangerCount === 0 && heroDownloadCount === 1,
		`${heroDangerCount} error(s), ${heroDownloadCount} download(s)`
	);

	// .xlsx is a ZIP internally; the extension must still pick the Excel tool.
	await home();
	await drop(join(FIXTURES, 'data.xlsx'));
	await waitForSlug('/excel-to-pdf');
	await page.locator('section ul > li').first().waitFor({ timeout: 15_000 });
	check('universal: a spreadsheet opens the Excel tool', page.url().includes('/excel-to-pdf'));

	// A PDF can become DOCX or JPG, so the chooser has to appear.
	await home();
	await drop(join(FIXTURES, 'report.pdf'));
	await page.getByRole('dialog').waitFor({ timeout: 15_000 });
	check(
		'universal: a PDF offers DOCX and JPG',
		(await page.getByRole('button', { name: /Convert to DOCX/ }).count()) === 1 &&
			(await page.getByRole('button', { name: /Convert to JPG/ }).count()) === 1
	);
	check(
		'universal: one PDF does not offer a merge that cannot run',
		(await page.getByRole('button', { name: /Convert to PDF/ }).count()) === 0
	);
	await page.getByRole('button', { name: /Convert to JPG/ }).click();
	await waitForSlug('/pdf-to-jpg');
	await page.locator('section ul > li').first().waitFor({ timeout: 15_000 });
	check('universal: choosing an output opens that tool', (await queuedCount()) === 1);
	check(
		'universal: home stays the only place with a hero drop zone',
		(await page.locator('.dropzone').count()) === 1
	);

	// Two PDFs can be merged, so the chooser offers it again.
	await home();
	await drop([join(FIXTURES, 'report.pdf'), join(FIXTURES, 'scan.pdf')]);
	await page.getByRole('dialog').waitFor({ timeout: 15_000 });
	check(
		'universal: two PDFs offer a merge',
		(await page.getByRole('button', { name: /Convert to PDF/ }).count()) === 1
	);
	await page.getByRole('button', { name: 'Cancel' }).click();

	// Unsupported files are explained, never silently ignored.
	await home();
	await drop({
		name: 'notes.txt',
		mimeType: 'text/plain',
		buffer: Buffer.from('not a converter input')
	});
	await page.getByRole('alert').waitFor({ timeout: 15_000 });
	check(
		'universal: an unsupported file is explained',
		(await page.getByRole('alert').innerText()).includes('not recognized')
	);
	check('universal: an unsupported file stays on the home page', !page.url().includes('/image-'));

	// A mixed drop keeps the valid file usable and reports the rest.
	await home();
	await drop([
		{
			name: 'tone.wav',
			mimeType: 'audio/wav',
			buffer: await readFile(join(FIXTURES, 'tone.wav'))
		},
		{ name: 'notes.txt', mimeType: 'text/plain', buffer: Buffer.from('still not an input') }
	]);
	await page.getByRole('dialog').waitFor({ timeout: 15_000 });
	check(
		'universal: a mixed drop reports the refused file',
		(await page.getByRole('alert').innerText()).includes('not recognized')
	);
	check(
		'universal: a mixed drop keeps the valid file available',
		(await page.getByRole('button', { name: /Convert to MP3/ }).count()) === 1
	);
	await page.getByRole('button', { name: 'Cancel' }).click();

	// Separate file types become separate groups; the rest wait, not vanish.
	await home();
	await drop([join(FIXTURES, 'pixel.png'), join(FIXTURES, 'report.pdf')]);
	await page.getByRole('dialog').waitFor({ timeout: 15_000 });
	check(
		'universal: two file types make two groups',
		(await page.getByText('need different converters').count()) === 1
	);
	await page.getByRole('button', { name: /Convert to PNG/ }).click();
	await waitForSlug('/image-converter');
	await page.getByText(/needs? a different converter/).waitFor({ timeout: 15_000 });
	check(
		'universal: the other group waits instead of vanishing',
		(await page.getByText(/needs? a different converter/).count()) === 1
	);
	await page.getByRole('link', { name: 'Choose for the rest' }).click();
	await page.waitForFunction(
		() => location.pathname.replace(/\/$/, '').endsWith('/converty'),
		null,
		{
			timeout: 15_000
		}
	);
	await page.getByRole('dialog').waitFor({ timeout: 15_000 });
	check(
		'universal: the waiting group comes back on the home page',
		(await page.getByRole('button', { name: /Convert to DOCX/ }).count()) === 1
	);
	await page.getByRole('button', { name: 'Cancel' }).click();

	// Dropping on a tool page adds to that tool instead of navigating away.
	await page.goto(`${BASE}/image-converter`, { waitUntil: 'networkidle' });
	await page.evaluate(() => {
		const dataTransfer = new DataTransfer();
		dataTransfer.items.add(
			new File([new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])], 'dropped.png', {
				type: 'image/png'
			})
		);
		window.dispatchEvent(new DragEvent('dragenter', { dataTransfer }));
	});
	await page.waitForFunction(() => document.body.innerText.includes('Drop files anywhere'), null, {
		timeout: 5_000
	});
	check('universal: dragging anywhere shows an overlay', true);
	await page.evaluate(() => {
		const dataTransfer = new DataTransfer();
		dataTransfer.items.add(
			new File([new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])], 'dropped.png', {
				type: 'image/png'
			})
		);
		window.dispatchEvent(new DragEvent('drop', { dataTransfer }));
	});
	await page.waitForFunction(
		() => document.querySelectorAll('section ul > li').length === 1,
		null,
		{
			timeout: 15_000
		}
	);
	check(
		'universal: a compatible drop joins the current tool',
		page.url().includes('/image-converter')
	);
}

/* ---------- 1. Image ---------- */
{
	const file = await convert('image-converter', join(FIXTURES, 'pixel.png'), '1 file');
	check('image: yields a PNG', (await signature(file, 8)).includes('PNG'), file);
	check('image: filename keeps .png', file.endsWith('.png'), file);

	const largest = await page.evaluate(() =>
		Math.max(...performance.getEntriesByType('resource').map((entry) => entry.encodedBodySize))
	);
	check('perf: image tool never downloads the PDF engine', largest < 200_000, `${largest} bytes`);
}

/* ---------- 1b. Image format → format ---------- */
{
	const jpeg = await convert('image-converter', join(FIXTURES, 'pixel.png'), '1 file', {
		format: 'jpeg'
	});
	check('image: outputs JPEG', (await signature(jpeg, 3)) === '\xFF\xD8\xFF', jpeg);
	check('image: JPEG filename', jpeg.endsWith('.jpg'), jpeg);

	const webp = await convert('image-converter', join(FIXTURES, 'pixel.png'), '1 file', {
		format: 'webp'
	});
	const webpHead = await signature(webp, 12);
	check('image: outputs WebP', webpHead.startsWith('RIFF') && webpHead.endsWith('WEBP'), webp);
	check('image: WebP filename', webp.endsWith('.webp'), webp);
}

/* ---------- 1c. HEIC input decodes and honours the resize option ---------- */
{
	// HEIC is decoded by libheif's WASM build, which is not eval-based and
	// therefore runs under this page's `script-src 'self' 'wasm-unsafe-eval'`.
	// The block below asserts a real conversion; the earlier version of this
	// test could only assert a fast, explained refusal.
	const heic = join(FIXTURES, 'photo.heic');
	if (!existsSync(heic)) console.log('skip  heic: photo.heic fixture is missing');

	async function attempt(slug, optionValues = {}) {
		await page.goto(`${BASE}/${slug}`, { waitUntil: 'networkidle' });
		await page.waitForSelector('h1');
		for (const [key, value] of Object.entries(optionValues)) {
			await page.selectOption(`#option-${key}`, value);
		}
		await addFiles(heic);
		const button = page.getByRole('button', { name: /Convert 1 file/ });
		await button.waitFor({ state: 'visible', timeout: 15_000 });
		await page.waitForFunction(
			() => !document.querySelector('button.btn-primary')?.hasAttribute('disabled')
		);
		await button.click();
		// Racing the two terminal states is what keeps a regression to an
		// unsettled promise from stalling the whole suite.
		const outcome = await Promise.race([
			page.waitForSelector('.alert-success', { timeout: 40_000 }).then(() => 'done'),
			page
				.locator('.badge-danger')
				.first()
				.waitFor({ state: 'visible', timeout: 40_000 })
				.then(() => 'error')
		]).catch(() => 'timeout');
		const message = await page
			.locator('li')
			.filter({ hasText: /cannot be decoded|could not be decoded|security policy/i })
			.first()
			.innerText()
			.catch(() => '');
		return { outcome, message };
	}

	const resized = await convert('image-converter', heic, '1 file', {
		format: 'jpeg',
		maxWidth: '1280'
	});
	check('heic: yields JPEG bytes', (await signature(resized, 3)) === '\xFF\xD8\xFF', resized);
	check('heic: JPEG filename', resized.endsWith('.jpg'), resized);

	// The fixture is 1600 × 1200 before any option is applied.
	const after = await imageSize(resized);
	check(
		'heic: resize option is honoured',
		after.width === 1280 && after.height > 0 && after.height <= 1280,
		`1600×1200 → ${after.width}×${after.height}`
	);

	const outputTypes = await page.evaluate(() => window.__blobTypes ?? []);
	check(
		'heic: output is image/jpeg',
		outputTypes.includes('image/jpeg') && !outputTypes.includes('image/png'),
		outputTypes.join(', ')
	);

	const fallbacks = await page.evaluate(() => window.__workerFallbacks ?? 0);
	check(
		'heic: decoded in a worker, not on the main thread',
		fallbacks === 0,
		`${fallbacks} fallback(s)`
	);

	const plain = await convert('heic-to-jpg', heic, '1 file');
	check('heic-to-jpg: output is image/jpeg', (await signature(plain, 3)) === '\xFF\xD8\xFF', plain);

	// "Original size" must stay a no-op: only ever downscale, never enlarge.
	const fullSize = await imageSize(plain);
	check(
		'heic-to-jpg: original dimensions are preserved',
		fullSize.width === 1600 && fullSize.height === 1200,
		`${fullSize.width}×${fullSize.height}`
	);

	// Re-running the route must reach a terminal state, never sit at "Converting"
	// forever — the failure mode the original decoder had.
	const repeat = await attempt('heic-to-jpg');
	check(
		'heic: a repeat run finishes instead of hanging',
		repeat.outcome === 'done',
		repeat.outcome
	);

	// Options are remembered per tool, so put this tool back before the batch blocks.
	await page.goto(`${BASE}/image-converter`, { waitUntil: 'networkidle' });
	const reset = page.getByRole('button', { name: 'Reset options' });
	if (await reset.count()) await reset.click();
}

/* ---------- 2. Word to PDF: layout fidelity against the DOCX itself ---------- */
{
	const file = await convert('word-to-pdf', join(FIXTURES, 'letter.docx'), '1 file');
	check('word→pdf: yields a PDF', (await signature(file, 5)) === '%PDF-', file);
	const text = await pdfText(file);
	const pages = await pdfDetail(file);

	check('word→pdf: keeps heading text', text.includes('Project update'));
	check('word→pdf: keeps table cells', text.includes('Design') && text.includes('Done'));

	// Geometry comes from the document's own sectPr (A4: 595.28 × 841.89 pt).
	check(
		'word→pdf: page size matches the document sectPr',
		Math.abs(pages[0].width - 595.28) < 1 && Math.abs(pages[0].height - 841.89) < 1,
		`${pages[0].width} × ${pages[0].height} pt`
	);

	// Left margin = 1440 twips = 72 pt; the heading must start there.
	const heading = pages[0].items.find((item) => item.str.includes('Project update'));
	check(
		'word→pdf: text starts at the document margin (72pt)',
		heading && Math.abs(heading.x - 72) <= 4,
		`x=${heading?.x}`
	);

	// Heading run is 16pt in the fixture; body runs are 11pt.
	const body = pages[0].items.find((item) => item.str.includes('paragraph with'));
	check(
		'word→pdf: heading font larger than body font',
		heading && body && heading.size > body.size + 2,
		`heading=${heading?.size}pt body=${body?.size}pt`
	);

	// Document header (right-aligned italic) and footer PAGE/NUMPAGES fields.
	check('word→pdf: renders the document header', text.includes('Confidential draft'));
	check('word→pdf: renders footer PAGE field', /Page \d+ of \d+/.test(text), text.slice(-60));
	check(
		'word→pdf: no injected page markers the document did not ask for',
		!/\d+\s*\/\s*\d+/.test(text),
		text.slice(-60)
	);

	// The first page is rendered only after a click, so no PDF engine is loaded early.
	await page.getByRole('button', { name: 'Preview first page' }).click();
	await page.waitForSelector('img[alt^="First page of"]', { timeout: 20_000 });
	check(
		'word→pdf: previews the first page on demand',
		await page.locator('img[alt^="First page of"]').isVisible()
	);
}

/* ---------- 2b. Word to PDF: merges, links, page breaks ---------- */
{
	// The merged/link assertions need the parse output, which is discarded once
	// rendered, so this one conversion opts in to the parser's text outline.
	await page.goto(`${BASE}/word-to-pdf`, { waitUntil: 'networkidle' });
	await page.evaluate(() => {
		window.__docxDebugModel = true;
		window.__docxOutline = undefined;
	});
	await addFiles(join(FIXTURES, 'merged.docx'));
	await page.waitForFunction(
		() => !document.querySelector('button.btn-primary')?.hasAttribute('disabled')
	);
	await page.getByRole('button', { name: /Convert 1 file/ }).click();
	await page.waitForSelector('.alert-success', { timeout: 120_000 });
	const downloadPromise = page.waitForEvent('download', { timeout: 30_000 });
	await page.locator('button[aria-label^="Download "]').first().click();
	const merged = join(OUT, 'word-to-pdf-merged.pdf');
	await (await downloadPromise).saveAs(merged);

	const outline = await page.evaluate(() => window.__docxOutline ?? null);
	const blocks = outline?.[0] ?? [];
	const tables = blocks.filter((block) => block.kind === 'table');
	const table = tables[0];

	// A vertically merged cell is absorbed by the cell above it, so its text is
	// present in exactly one cell of the grid and the rest are marked skipped.
	const spanning = table
		? table.rows.flatMap((row, index) =>
				row
					.filter((cell) => cell.text.includes('Spanning label'))
					.map((cell) => ({ row: index, cell }))
			)
		: [];
	const visible = spanning.filter((entry) => !entry.cell.skip);
	check(
		'docx: vMerge continuation cells are absorbed, not repeated',
		spanning.length === 3 &&
			visible.length === 1 &&
			visible[0].row === 1 &&
			spanning.filter((entry) => entry.row > 1).every((entry) => entry.cell.skip),
		JSON.stringify(spanning.map((entry) => [entry.row, entry.cell.skip]))
	);
	check(
		'docx: a vMerge restart measures its full row span',
		visible[0]?.cell.rowSpan === 3,
		JSON.stringify(spanning.map((entry) => entry.cell.rowSpan))
	);
	// The horizontal merge shifts the vMerge cell from tc index 1 to tc index 2,
	// so a run matched on tc index finds no continuation above it.
	const restartIndex =
		table?.rows[1].findIndex((cell) => cell.text.includes('Spanning label')) ?? -1;
	const continueIndex =
		table?.rows[2].findIndex((cell) => cell.text.includes('Spanning label')) ?? -1;
	check(
		'docx: vMerge runs are matched on grid columns, not tc index',
		restartIndex >= 0 &&
			continueIndex >= 0 &&
			restartIndex !== continueIndex &&
			visible[0]?.cell.rowSpan === 3,
		`restart at tc ${restartIndex}, continue at tc ${continueIndex}`
	);
	check(
		'docx: gridSpan survives alongside a vertical merge',
		table?.rows[0].length === 1 &&
			table?.rows[0][0].colSpan === 4 &&
			table?.rows[1][0].colSpan === 2,
		JSON.stringify(table?.rows.map((row) => row.map((cell) => [cell.text, cell.colSpan])))
	);

	const prose = blocks.find((block) => block.kind === 'p' && block.text.includes('full report'));
	check(
		'docx: hyperlink targets are kept, not just their text',
		prose?.links.includes('https://example.com/quarterly-report') &&
			prose.text.includes('Read the full report'),
		JSON.stringify(prose?.links)
	);

	const breakAt = blocks.findIndex((block) => block.kind === 'pagebreak');
	check(
		'docx: an in-paragraph page break adds no empty paragraph',
		breakAt >= 0 &&
			blocks.slice(breakAt + 1).every((block) => block.kind !== 'p' || block.text.trim() !== ''),
		JSON.stringify(blocks.slice(breakAt - 1, breakAt + 2))
	);

	// End to end: whatever the model says, the page must not draw the text thrice.
	const mergedText = await pdfText(merged);
	const occurrences = mergedText.split('Spanning label').length - 1;
	check('docx: merged cells are not duplicated', occurrences === 1, `${occurrences} occurrence(s)`);
	check(
		'docx: merged-cell table keeps its other cells',
		['Merged header', 'Overview', 'Alpha', 'North', 'Gamma', 'Zeta'].every((value) =>
			mergedText.includes(value)
		),
		mergedText.slice(0, 200)
	);

	const mergedPages = await pdfDetail(merged);
	const closing = mergedPages[1]?.items.find((item) =>
		item.str.includes('Start of the second page')
	);
	check(
		'docx: the page break starts a new page exactly once',
		mergedPages.length === 2 &&
			mergedPages[0].items.some((item) => item.str.includes('End of the first page')) &&
			Boolean(closing),
		`${mergedPages.length} page(s)`
	);
	// A blank paragraph left behind by the break pushed the first line down one
	// line height; the two pages' first lines must sit at the same offset.
	const opening = mergedPages[0]?.items.find((item) => item.str.includes('Read the'));
	check(
		'docx: text after a page break starts at the top margin',
		Boolean(opening && closing) &&
			Math.abs(mergedPages[0].height - opening.y - (mergedPages[1].height - closing.y)) <= 6,
		`page1 top offset=${opening ? mergedPages[0].height - opening.y : NaN} page2=${closing ? mergedPages[1].height - closing.y : NaN}`
	);

	// T4 keeps the target in the model; the page must carry it, not just blue text.
	const links = await pdfLinks(merged);
	check(
		'docx: a hyperlink becomes a link annotation',
		links.some((url) => url === 'https://example.com/quarterly-report'),
		links.join(', ')
	);
}

/* ---------- 2c. Word to PDF: images and nested tables are not dropped ---------- */
{
	const file = await convert('word-to-pdf', join(FIXTURES, 'images.docx'), '1 file');
	const text = await pdfText(file);
	const pages = await pdfImages(file);
	const pageHeightMm = pages[0].height / MM_PT;
	const firstPage = pages[0].images;

	// The fixture puts one image in a table cell and one that is taller than the
	// A4 content box, plus a nested table and a table in the header band.
	check(
		'word→pdf: image inside a table cell is present',
		firstPage.some((image) => image.topMm > 25.4),
		`${firstPage.length} image(s) on page 1`
	);
	check(
		'word→pdf: nested table text survives the cell',
		text.includes('Inner A') && text.includes('Inner B') && text.includes('Nested table follows'),
		text.slice(0, 260)
	);
	check(
		'word→pdf: table in the header renders its text',
		text.includes('Header col A') && text.includes('Header col B'),
		text.slice(0, 160)
	);

	// Word sized the tall image at 10.6 × 370 mm; being inside the content box
	// proves it was scaled, and no page may paint anything past the MediaBox.
	const tall = pages.flatMap((page) => page.images).sort((a, b) => b.hMm - a.hMm)[0];
	check(
		'word→pdf: an over-tall image is scaled into the content box',
		Boolean(tall) && tall.hMm <= pageHeightMm - 50.8 + 0.5 && tall.topMm >= 25,
		tall ? `${tall.hMm.toFixed(1)} mm at ${tall.topMm.toFixed(1)} mm` : 'image missing'
	);
	const stray = pages.flatMap((page, index) =>
		page.images
			.filter(
				(image) =>
					image.topMm < -0.5 ||
					image.topMm + image.hMm > page.height / MM_PT + 0.5 ||
					image.xMm < -0.5 ||
					image.xMm + image.wMm > page.width / MM_PT + 0.5
			)
			.map((image) => `${index + 1}:${image.topMm.toFixed(1)}+${image.hMm.toFixed(1)}`)
	);
	check('word→pdf: no image is drawn outside the MediaBox', stray.length === 0, stray.join(', '));
}

/* ---------- 2d. Word to PDF: images inside the header band ---------- */
{
	const file = await convert('word-to-pdf', join(FIXTURES, 'header-image.docx'), '1 file');
	const pages = await pdfImages(file);
	const inHeader = (page) =>
		page.images.filter((image) => image.topMm + image.hMm <= 25.4 && image.topMm >= 0);

	check(
		'word→pdf: header image is drawn, not skipped',
		inHeader(pages[0]).length > 0,
		JSON.stringify(pages[0].images.map((image) => image.topMm.toFixed(1)))
	);
	// A running part repeats: every page must carry it, not only the first.
	check(
		'word→pdf: the header image repeats on every page',
		pages.every((page) => inHeader(page).length > 0),
		`${pages.length} page(s)`
	);
}

/* ---------- 2e. Word to PDF: an undecodable image is reported, not deleted ---------- */
{
	const file = await convert('word-to-pdf', join(FIXTURES, 'broken-image.docx'), '1 file');
	const text = await pdfText(file);
	check(
		'word→pdf: a failed image does not fail the document',
		text.includes('Undecodable image ahead') && text.includes('Text after the image')
	);
	const notice = await page
		.locator('.alert-warning')
		.first()
		.innerText()
		.catch(() => '');
	check(
		'word→pdf: a dropped image is surfaced to the user',
		/could not be decoded/i.test(notice),
		notice.slice(0, 120)
	);
}

/* ---------- 3. Excel to PDF ---------- */
{
	const file = await convert('excel-to-pdf', join(FIXTURES, 'data.xlsx'), '1 file');
	check('excel→pdf: yields a PDF', (await signature(file, 5)) === '%PDF-', file);
	const text = await pdfText(file);
	check('excel→pdf: keeps sheet name', text.includes('Sales'));
	check('excel→pdf: keeps values', text.includes('Notebook') && text.includes('1260'));
	const workers = await page.evaluate(() => window.__workerCount ?? 0);
	check('perf: excel→pdf conversion ran in a worker', workers > 0, `${workers} worker(s)`);
	const fallbacks = await page.evaluate(() => window.__workerFallbacks ?? 0);
	check(
		'perf: excel→pdf never fell back to the main thread',
		fallbacks === 0,
		`${fallbacks} fallback(s)`
	);
	check(
		'excel→pdf: reports the page count',
		(await page.locator('text=/\\d+ pages?/').count()) > 0
	);
}

/* ---------- 4. PDF to Word ---------- */
{
	const file = await convert('pdf-to-word', join(FIXTURES, 'report.pdf'), '1 file');
	const zip = unzipSync(new Uint8Array(await readFile(file)));
	const xml = zip['word/document.xml'] ? new TextDecoder().decode(zip['word/document.xml']) : '';
	check('pdf→word: valid docx zip', Object.keys(zip).includes('word/document.xml'), file);
	check('pdf→word: keeps first-page text', xml.includes('Quarterly'));
	check('pdf→word: keeps second-page text', xml.includes('Second') && xml.includes('page'));
	check(
		'pdf→word: table is editable cells',
		/<w:tbl[ >]/.test(xml) && /<w:tc[ >][\s\S]*?North[\s\S]*?<\/w:tc>/.test(xml)
	);
	check(
		'pdf→word: keeps PDF page size',
		(xml.match(/<w:pgSz w:w="11906" w:h="16838"/g) ?? []).length === 2
	);
	check(
		'pdf→word: keeps heading sizes',
		/<w:sz w:val="36"\/>[\s\S]*?Quarterly report/.test(xml) &&
			/<w:sz w:val="28"\/>[\s\S]*?Method notes/.test(xml)
	);
	check('pdf→word: keeps page break', (xml.match(/<w:sectPr/g) ?? []).length === 2);
	const workers = await page.evaluate(() => window.__workerCount ?? 0);
	check('perf: pdf→word conversion ran in a worker', workers > 0, `${workers} worker(s)`);
	const fallbacks = await page.evaluate(() => window.__workerFallbacks ?? 0);
	check(
		'perf: pdf→word never fell back to the main thread',
		fallbacks === 0,
		`${fallbacks} fallback(s)`
	);
}

/* ---------- 4a. PDF to Word: a two-column page keeps its columns ---------- */
{
	const file = await convert('pdf-to-word', join(FIXTURES, 'two-column.pdf'), '1 file');
	const zip = unzipSync(new Uint8Array(await readFile(file)));
	const xml = zip['word/document.xml'] ? new TextDecoder().decode(zip['word/document.xml']) : '';
	const body = [...xml.matchAll(/<w:t[^>]*>([^<]*)<\/w:t>/g)].map((match) => match[1]).join(' ');
	check(
		'pdf→word: two-column text keeps columns',
		/<w:tbl[ >]/.test(xml) === false,
		xml.slice(0, 200)
	);
	check(
		'pdf→word: left column precedes right',
		body.indexOf('narrative of the year') > -1 &&
			body.indexOf('narrative of the year') < body.indexOf('Revenue rose by eleven percent'),
		body.slice(0, 220)
	);
	check(
		'pdf→word: neither column is interleaved',
		!body.includes('set Revenue') && !body.includes('figures that support it. Revenue'),
		body.slice(0, 220)
	);
}

/* ---------- 5. Image ↔ PDF and worker execution ---------- */
{
	const file = await convert('jpg-to-pdf', join(FIXTURES, 'photo.jpg'), '1 file');
	check('jpg→pdf: yields a PDF', (await signature(file, 5)) === '%PDF-', file);
	const workers = await page.evaluate(() => window.__workerCount ?? 0);
	check('perf: image conversion ran in a worker', workers > 0, `${workers} worker(s)`);
}

{
	const file = await convert('image-to-pdf', join(FIXTURES, 'pixel.png'), '1 file', {
		mode: 'single'
	});
	check('image→pdf: yields a PDF', (await signature(file, 5)) === '%PDF-', file);
}

/* ---------- 5a. Combine images, merge and split PDFs ---------- */
async function convertCombined(slug, files, countLabel, optionValues = {}) {
	await page.goto(`${BASE}/${slug}`, { waitUntil: 'networkidle' });
	await page.waitForSelector('h1');
	for (const [key, value] of Object.entries(optionValues)) {
		await page.selectOption(`#option-${key}`, value);
	}
	await addFiles(files);
	const button = page.getByRole('button', { name: new RegExp(`Convert ${countLabel}`) });
	await button.waitFor({ state: 'visible', timeout: 15_000 });
	await page.waitForFunction(
		() => !document.querySelector('button.btn-primary')?.hasAttribute('disabled')
	);
	await button.click();
	await page.waitForSelector('.alert-success', { timeout: 120_000 });
	const download = page.getByRole('button', { name: /^Download .+\.pdf$/ });
	await download.waitFor({ state: 'visible', timeout: 60_000 });
	const downloadPromise = page.waitForEvent('download', { timeout: 30_000 });
	await download.click();
	const saved = await downloadPromise;
	const target = join(OUT, `${slug}-${saved.suggestedFilename()}`);
	await saved.saveAs(target);
	return target;
}

{
	// A single image is a complete batch in combined mode; it must not fall
	// through to the Merge PDF rule that needs two documents.
	const file = await convertCombined('image-to-pdf', [join(FIXTURES, 'pixel.png')], '1 file', {
		mode: 'combined'
	});
	check('combine: a single image yields one PDF', (await signature(file, 5)) === '%PDF-', file);
	const pages = await pdfDetail(file);
	check('combine: a single image stays one page', pages.length === 1, `${pages.length} pages`);
	check(
		'combine: a single image raises no error',
		(await page.locator('.alert-danger').count()) === 0
	);
}

{
	const file = await convertCombined(
		'image-to-pdf',
		[join(FIXTURES, 'wide.png'), join(FIXTURES, 'tall.png')],
		'2 files',
		{ mode: 'combined' }
	);
	check('combine: yields one PDF', (await signature(file, 5)) === '%PDF-', file);
	const pages = await pdfDetail(file);
	check('combine: one page per image', pages.length === 2, `${pages.length} pages`);
	check(
		'combine: pages follow list order and auto-orientation',
		pages[0].width > pages[0].height && pages[1].height > pages[1].width,
		`${Math.round(pages[0].width)}×${Math.round(pages[0].height)} then ${Math.round(pages[1].width)}×${Math.round(pages[1].height)}`
	);
	check(
		'combine: rows show the page order',
		(await page.getByRole('group', { name: /Order of/ }).count()) === 2
	);
}

{
	// Reorder with the keyboard/button path, then rebuild the combined PDF.
	await page.getByRole('button', { name: 'Move tall.png up' }).click();
	await page.getByRole('button', { name: 'Re-run with new settings' }).click();
	const download = page.getByRole('button', { name: /^Download .+\.pdf$/ });
	// The old combined file is cleared when the re-run starts; wait for the new one.
	await download.waitFor({ state: 'hidden', timeout: 15_000 }).catch(() => {});
	await download.waitFor({ state: 'visible', timeout: 60_000 });
	const downloadPromise = page.waitForEvent('download', { timeout: 30_000 });
	await download.click();
	const saved = await downloadPromise;
	const target = join(OUT, 'image-to-pdf-reordered.pdf');
	await saved.saveAs(target);
	const pages = await pdfDetail(target);
	check(
		'combine: reordering changes page order',
		pages[0].height > pages[0].width && pages[1].width > pages[1].height,
		`${Math.round(pages[0].width)}×${Math.round(pages[0].height)} then ${Math.round(pages[1].width)}×${Math.round(pages[1].height)}`
	);
}

{
	// Merge requires two files: Convert stays disabled with one.
	await page.goto(`${BASE}/merge-pdf`, { waitUntil: 'networkidle' });
	await addFiles(join(FIXTURES, 'report.pdf'));
	await page.waitForSelector('button[data-convert]');
	check(
		'merge: one file is not enough',
		await page.locator('button[data-convert]').first().isDisabled()
	);

	const file = await convertCombined(
		'merge-pdf',
		[join(FIXTURES, 'report.pdf'), join(FIXTURES, 'scan.pdf')],
		'2 files'
	);
	check('merge: yields one PDF', (await signature(file, 5)) === '%PDF-', file);
	const pages = await pdfDetail(file);
	check('merge: page count is the sum of inputs', pages.length === 3, `${pages.length} pages`);
	const text = await pdfText(file);
	check('merge: keeps the first document first', text.includes('Quarterly report'));
}

{
	const zipFile = await convert('split-pdf', join(FIXTURES, 'report.pdf'), '1 file', {
		mode: 'every'
	});
	check('split: every page is a ZIP', zipFile.endsWith('.zip'), zipFile);
	const entries = Object.keys(unzipSync(new Uint8Array(await readFile(zipFile)))).sort();
	check('split: one PDF per page', entries.length === 2, entries.join(','));

	const single = await convert('split-pdf', join(FIXTURES, 'report.pdf'), '1 file', {
		mode: 'range',
		ranges: '2'
	});
	check('split: a single range is one PDF', single.endsWith('.pdf'), single);
	const pages = await pdfDetail(single);
	check('split: range keeps the requested page count', pages.length === 1, `${pages.length} pages`);
	check(
		'split: range starts at the requested page',
		(await pdfText(single)).includes('Method notes')
	);

	// Repeating a range is valid input and must not collapse into one ZIP entry.
	const repeated = await convert('split-pdf', join(FIXTURES, 'report.pdf'), '1 file', {
		mode: 'range',
		ranges: '1-2, 1-2'
	});
	const repeatedEntries = Object.keys(unzipSync(new Uint8Array(await readFile(repeated))));
	check(
		'split: repeated ranges produce distinct files',
		repeatedEntries.length === 2 && new Set(repeatedEntries).size === 2,
		repeatedEntries.join(',')
	);
}

{
	await page.goto(`${BASE}/split-pdf`, { waitUntil: 'networkidle' });
	await page.fill('#option-ranges', '9');
	await addFiles(join(FIXTURES, 'report.pdf'));
	await page.waitForSelector('button[data-convert]');
	await page.locator('button[data-convert]').first().click();
	await page.getByText(/outside this document/).waitFor({ timeout: 20_000 });
	check('split: an invalid range explains the valid ones', true);
}

/* ---------- 5d. Annotate: watermark, page numbers, header/footer ---------- */
/** Per-page text, so an assertion can name the page an annotation sits on. */
const pageTexts = (pages) => pages.map((page) => page.items.map((item) => item.str).join(' '));

/** Finds the laid-out run that holds a piece of annotation text. */
const runOn = (pages, index, snippet) =>
	pages[index].items.find((item) => item.str.includes(snippet));

{
	const file = await convert('watermark-pdf', join(FIXTURES, 'report.pdf'), '1 file', {
		text: 'DRAFT COPY'
	});
	check('watermark: yields a PDF', (await signature(file, 5)) === '%PDF-', file);
	const pages = await pdfDetail(file);
	const text = pageTexts(pages);
	check('watermark: keeps the page count', pages.length === 2, `${pages.length} pages`);
	check(
		'watermark: the stamp lands on every page',
		text.every((page) => page.includes('DRAFT COPY')),
		text.join(' || ')
	);
	check(
		'watermark: the original text stays selectable underneath',
		text[0].includes('Quarterly report') && text[1].includes('Method notes')
	);
	const stamp = runOn(pages, 0, 'DRAFT');
	check(
		'watermark: the default centre anchor lands mid-page',
		Boolean(stamp) &&
			stamp.x > pages[0].width * 0.15 &&
			stamp.x < pages[0].width * 0.85 &&
			stamp.y > pages[0].height * 0.3 &&
			stamp.y < pages[0].height * 0.7,
		stamp
			? `${Math.round(stamp.x)},${Math.round(stamp.y)} of ${Math.round(pages[0].width)}×${Math.round(pages[0].height)}`
			: '(missing)'
	);
	const workers = await page.evaluate(() => window.__workerCount ?? 0);
	check('perf: watermark conversion ran in a worker', workers > 0, `${workers} worker(s)`);
	const fallbacks = await page.evaluate(() => window.__workerFallbacks ?? 0);
	check(
		'perf: watermark never fell back to the main thread',
		fallbacks === 0,
		`${fallbacks} fallback(s)`
	);
}

{
	// A range touches only the named pages; the rest keep their original runs.
	const file = await convert('watermark-pdf', join(FIXTURES, 'report.pdf'), '1 file', {
		text: 'RANGE MARK',
		range: '2',
		rotation: '0',
		position: 'top-left'
	});
	const pages = await pdfDetail(file);
	const text = pageTexts(pages);
	check(
		'annotate: a range leaves the page count alone',
		pages.length === 2,
		`${pages.length} pages`
	);
	check(
		'annotate: a page outside the range is untouched',
		!text[0].includes('RANGE MARK') && text[0].includes('Quarterly report'),
		text[0].slice(0, 90)
	);
	check(
		'annotate: the page inside the range is stamped',
		text[1].includes('RANGE MARK'),
		text[1].slice(0, 90)
	);
	const stamp = runOn(pages, 1, 'RANGE MARK');
	check(
		'annotate: the chosen anchor is honoured',
		Boolean(stamp) && stamp.y > pages[1].height - 60 && stamp.x < pages[1].width * 0.3,
		stamp ? `${Math.round(stamp.x)},${Math.round(stamp.y)}` : '(missing)'
	);
}

{
	// skipFirst is the default: the cover carries no number and the first
	// numbered page is the one `startAt` names.
	const skipped = await convert('page-numbers-pdf', join(FIXTURES, 'report.pdf'), '1 file', {
		skipFirst: 'yes',
		startAt: '1',
		format: 'slash'
	});
	const skippedText = pageTexts(await pdfDetail(skipped));
	check(
		'page numbers: skipFirst leaves the cover unnumbered',
		!/\d+ \/ \d+/.test(skippedText[0]),
		skippedText[0].slice(0, 90)
	);
	check(
		'page numbers: the first numbered page starts at startAt',
		skippedText[1].includes('1 / 1'),
		skippedText[1].slice(-40)
	);

	// startAt counts from the first page that is actually numbered, so skipping
	// the cover must not leave the count starting at 4.
	const started = await convert('page-numbers-pdf', join(FIXTURES, 'report.pdf'), '1 file', {
		skipFirst: 'yes',
		startAt: '3',
		format: 'page'
	});
	const startedPages = await pdfDetail(started);
	const startedText = pageTexts(startedPages);
	check(
		'page numbers: startAt sets the number of the first numbered page',
		startedText[1].includes('Page 3 of 3'),
		startedText[1].slice(-40)
	);
	check(
		'page numbers: the skipped cover carries no number',
		!/Page \d+ of \d+/.test(startedText[0]),
		startedText[0].slice(-40)
	);
	const numberRun = startedPages[1].items.find((item) => /Page \d+ of \d+/.test(item.str));
	check(
		'page numbers: the default anchor sits at the bottom edge',
		Boolean(numberRun) && numberRun.y < 60,
		numberRun ? `${Math.round(numberRun.y)} of ${Math.round(startedPages[1].height)}` : '(missing)'
	);

	const numbered = await convert('page-numbers-pdf', join(FIXTURES, 'report.pdf'), '1 file', {
		skipFirst: 'no',
		startAt: '1',
		format: 'slash',
		position: 'top-right'
	});
	const numberedPages = await pdfDetail(numbered);
	const numberedText = pageTexts(numberedPages);
	check(
		'page numbers: numbering every page yields "1 / 2" and "2 / 2"',
		numberedText[0].includes('1 / 2') && numberedText[1].includes('2 / 2'),
		`${numberedText[0].slice(-20)} | ${numberedText[1].slice(-20)}`
	);
	const topRun = numberedPages[1].items.find((item) => item.str.includes('2 / 2'));
	check(
		'page numbers: the chosen position moves the number to the top',
		Boolean(topRun) && topRun.y > numberedPages[1].height - 60,
		topRun ? `${Math.round(topRun.y)}` : '(missing)'
	);
}

{
	const file = await convert('header-footer-pdf', join(FIXTURES, 'report.pdf'), '1 file', {
		left: 'Internal draft',
		center: 'Running title',
		right: '',
		placement: 'header',
		range: '2'
	});
	check('header/footer: yields a PDF', (await signature(file, 5)) === '%PDF-', file);
	const pages = await pdfDetail(file);
	const text = pageTexts(pages);
	check('header/footer: keeps the page count', pages.length === 2, `${pages.length} pages`);
	check(
		'header/footer: the entered slots appear on the page in range',
		text[1].includes('Internal draft') && text[1].includes('Running title'),
		text[1].slice(0, 90)
	);
	check(
		'header/footer: an empty slot draws nothing',
		(text[1].match(/Internal draft/g) ?? []).length === 1,
		text[1].slice(0, 90)
	);
	check(
		'header/footer: a page outside the range is untouched',
		!text[0].includes('Internal draft') && text[0].includes('Quarterly report'),
		text[0].slice(0, 90)
	);
	const leftRun = runOn(pages, 1, 'Internal draft');
	const centreRun = runOn(pages, 1, 'Running title');
	check(
		'header/footer: the left and centre slots stay apart',
		Boolean(leftRun) && Boolean(centreRun) && centreRun.x > leftRun.x,
		leftRun && centreRun ? `${Math.round(leftRun.x)} then ${Math.round(centreRun.x)}` : '(missing)'
	);
	check(
		'header/footer: the header sits at the top edge',
		Boolean(leftRun) && leftRun.y > pages[1].height - 60,
		leftRun ? `${Math.round(leftRun.y)} of ${Math.round(pages[1].height)}` : '(missing)'
	);

	const footer = await convert('header-footer-pdf', join(FIXTURES, 'report.pdf'), '1 file', {
		left: '',
		center: 'Bottom note',
		right: '',
		placement: 'footer',
		range: 'All pages'
	});
	const footerPages = await pdfDetail(footer);
	const footerRun = runOn(footerPages, 0, 'Bottom note');
	check(
		'header/footer: placement moves the line to the bottom edge',
		Boolean(footerRun) && footerRun.y < 60,
		footerRun ? `${Math.round(footerRun.y)} of ${Math.round(footerPages[0].height)}` : '(missing)'
	);
	check(
		'header/footer: a footer is on every page by default',
		pageTexts(footerPages).every((page) => page.includes('Bottom note'))
	);
}

{
	// Standard fonts cannot encode Cyrillic, so the copy must say so instead of
	// surfacing pdf-lib's "WinAnsi cannot encode" internals.
	await page.goto(`${BASE}/watermark-pdf`, { waitUntil: 'networkidle' });
	await page.fill('#option-text', 'Привет');
	await addFiles(join(FIXTURES, 'report.pdf'));
	await page.waitForSelector('button[data-convert]');
	await page.locator('button[data-convert]').first().click();
	await page.getByText(/standard PDF fonts cannot draw/).waitFor({ timeout: 20_000 });
	check('watermark: unsupported characters are refused in plain words', true);
}

/* ---------- 5a. PDF page editor ---------- */
{
	await page.goto(`${BASE}/pdf-editor`, { waitUntil: 'networkidle' });
	await page.waitForSelector('h1');
	await addFiles(join(FIXTURES, 'report.pdf'));
	const grid = page.locator('ol[aria-label="Pages in output order"] li');
	await grid.first().waitFor({ timeout: 30_000 });

	check(
		'editor: one card per source page',
		(await grid.count()) === 2,
		`${await grid.count()} cards`
	);

	// Thumbnails are drawn on demand, one page at a time, from the opened document.
	const thumb = page.locator('img[alt="Page 1 of the opened PDF"]');
	await thumb.waitFor({ timeout: 20_000 });
	const thumbUrl = await thumb.getAttribute('src');
	check(
		'editor: the grid renders a page thumbnail',
		(thumbUrl ?? '').startsWith('blob:'),
		(thumbUrl ?? '').slice(0, 12)
	);

	// Reorder with the keyboard path (the arrow buttons mirror the drag targets).
	await page.getByRole('button', { name: 'Move page 2 earlier' }).click();
	const order = () =>
		page.evaluate(() =>
			[...document.querySelectorAll('ol[aria-label="Pages in output order"] li')].map((item) =>
				item.getAttribute('data-page')
			)
		);
	const keyboardOrder = await order();
	check(
		'editor: reordering changes the output order',
		keyboardOrder.join(',') === '1,0',
		keyboardOrder.join(',')
	);
	await page.getByRole('button', { name: 'Move page 2 earlier' }).click();

	// Dragging a card is the pointer equivalent of the arrow buttons.
	await grid.nth(0).dragTo(grid.nth(1));
	const dragged = await order();
	check('editor: dragging a card reorders it', dragged.join(',') === '1,0', dragged.join(','));
	await grid.nth(1).dragTo(grid.nth(0));

	// Duplicating adds a second card for the same source page; deleting drops it again.
	await page.getByRole('button', { name: 'Duplicate page 1' }).click();
	const duplicated = await order();
	check(
		'editor: duplicating repeats a page in the grid',
		duplicated.join(',') === '0,0,1',
		duplicated.join(',')
	);
	await page.getByRole('button', { name: 'Delete page 2' }).click();

	// Rotate the first page, delete the second, then save what is left in the grid.
	await page.getByRole('button', { name: 'Rotate page 1 right' }).click();
	await page.getByRole('button', { name: 'Delete page 2' }).click();
	check(
		'editor: deleting leaves one page',
		(await grid.count()) === 1,
		`${await grid.count()} cards`
	);
	await page
		.getByRole('button', { name: /^Restore \d+ removed pages?$/ })
		.waitFor({ timeout: 5_000 });

	await page.locator('button[data-save]').click();
	const downloadButton = page.getByRole('button', { name: /^Download edited PDF$/ });
	await downloadButton.waitFor({ timeout: 60_000 });

	const downloadPromise = page.waitForEvent('download', { timeout: 30_000 });
	await downloadButton.click();
	const saved = await downloadPromise;
	const target = join(OUT, `pdf-editor-${saved.suggestedFilename()}`);
	await saved.saveAs(target);

	check('editor: output is a PDF', (await signature(target, 5)) === '%PDF-', target);
	const pages = await pdfDetail(target);
	check(
		'editor: rotate then delete produces the expected page count',
		pages.length === 1,
		`${pages.length} pages`
	);
	check(
		'editor: keeps the first page in the grid',
		(await pdfText(target)).includes('Quarterly report')
	);
	const angles = await pdfRotation(target);
	check('editor: a rotation is present in the output', angles[0] === 90, JSON.stringify(angles));
}

/* ---------- 5b. Compress image ---------- */
{
	const input = join(FIXTURES, 'noisy.jpg');
	if (!existsSync(input)) console.log('skip  compress: noisy.jpg is missing (needs ffmpeg)');
	const file = existsSync(input)
		? await convert('compress-image', input, '1 file', { preset: 'smallest' })
		: null;
	const original = (await readFile(input)).length;
	const compressed = file ? (await readFile(file)).length : original;
	check(
		'compress: output is smaller',
		file !== null && compressed < original,
		`${original} → ${compressed} bytes`
	);
	check(
		'compress: output is JPEG',
		file !== null && (await signature(file, 3)) === '\xFF\xD8\xFF',
		file ?? ''
	);

	const before = await imageSize(input);
	const after = file ? await imageSize(file) : before;
	check(
		'compress: dimensions are preserved',
		before.width === after.width && before.height === after.height,
		`${before.width}×${before.height} → ${after.width}×${after.height}`
	);
}

/* ---------- 5c. PDF to JPG ---------- */
{
	const file = await convert('pdf-to-jpg', join(FIXTURES, 'report.pdf'), '1 file');
	check('pdf→jpg: multi-page output is a ZIP', file.endsWith('.zip'), file);
	const entries = unzipSync(new Uint8Array(await readFile(file)));
	const pages = Object.keys(entries)
		.filter((name) => name.endsWith('.jpg'))
		.sort();
	check('pdf→jpg: one JPG per page', pages.length === 2, pages.join(','));
	check(
		'pdf→jpg: valid JPEG bytes',
		pages.length > 0 && entries[pages[0]][0] === 0xff && entries[pages[0]][1] === 0xd8,
		pages[0]
	);

	// The multi-page output is a ZIP, which no tool can consume: no next step.
	await page.waitForTimeout(500);
	check(
		'chain: a ZIP result offers no Continue',
		(await page.getByRole('button', { name: /^Continue with / }).count()) === 0,
		`${await page.getByRole('button', { name: /^Continue with / }).count()} buttons`
	);
}

/* ---------- 5d. Result chaining ---------- */
{
	// `goto` is client-side, so the URL flips before the new page has rendered;
	// waiting on the heading is what proves the destination actually mounted.
	const pathEndsWith = async (slug, heading) => {
		await page.waitForFunction(
			(value) => location.pathname.replace(/\/$/, '').endsWith(value),
			slug,
			{
				timeout: 15_000
			}
		);
		await page.waitForFunction(
			(name) => document.querySelector('h1')?.textContent?.trim() === name,
			heading,
			{ timeout: 15_000 }
		);
	};

	const file = await convert('word-to-pdf', join(FIXTURES, 'letter.docx'), '1 file');
	check('chain: the finished result is a PDF', (await signature(file, 5)) === '%PDF-', file);

	const continueButton = page.getByRole('button', {
		name: /^Continue with .+ in another tool$/
	});
	await continueButton.first().waitFor({ state: 'visible', timeout: 15_000 });
	check(
		'chain: a finished PDF offers Continue',
		(await continueButton.count()) === 1,
		`${await continueButton.count()} buttons`
	);

	await continueButton.first().click();
	await page.getByRole('dialog').waitFor({ timeout: 15_000 });
	check(
		'chain: a finished PDF offers DOCX and JPG',
		(await page.getByRole('button', { name: /Convert to DOCX/ }).count()) === 1 &&
			(await page.getByRole('button', { name: /Convert to JPG/ }).count()) === 1
	);
	check(
		'chain: one result never offers a merge that cannot run',
		(await page.getByRole('button', { name: /Convert to PDF/ }).count()) === 0
	);

	await page.keyboard.press('Escape');
	await page.waitForFunction(() => !document.querySelector('[role=dialog]'));
	check('chain: Escape closes the chooser', true);
	check(
		'chain: Escape returns focus to the Continue button',
		await page.evaluate(() =>
			Boolean(document.activeElement?.getAttribute('aria-label')?.startsWith('Continue with'))
		)
	);

	// Picking a target hands the result over: it arrives already queued.
	await continueButton.first().click();
	await page.getByRole('dialog').waitFor({ timeout: 15_000 });
	await page.getByRole('button', { name: /Convert to JPG/ }).click();
	await pathEndsWith('/pdf-to-jpg', 'PDF to JPG');
	await page.locator('section ul > li').first().waitFor({ timeout: 15_000 });
	check('chain: choosing a target opens that tool', page.url().includes('/pdf-to-jpg'), page.url());
	check(
		'chain: the chained file arrives already queued',
		(await page.locator('section ul > li').count()) === 1,
		`${await page.locator('section ul > li').count()} files`
	);
	check(
		'chain: the queued file keeps the result name',
		(await page.locator('section ul > li').first().innerText()).includes('letter.pdf')
	);
	check(
		'chain: chaining never auto-starts a conversion',
		(await page.locator('.alert-success').count()) === 0 &&
			(await page.getByRole('button', { name: /^Convert 1 file/ }).count()) === 1
	);
}

/* ---------- 5e. Chaining from a combined result card ---------- */
{
	const file = await convertCombined(
		'merge-pdf',
		[join(FIXTURES, 'report.pdf'), join(FIXTURES, 'scan.pdf')],
		'2 files'
	);
	check('chain/combined: the merge produced a PDF', (await signature(file, 5)) === '%PDF-', file);

	const mergedContinue = page.getByRole('button', {
		name: /^Continue with merged-.+\.pdf in another tool$/
	});
	await mergedContinue.waitFor({ state: 'visible', timeout: 15_000 });
	check(
		'chain/combined: the merged PDF offers Continue',
		(await mergedContinue.count()) === 1,
		`${await mergedContinue.count()} buttons`
	);

	// The row chooser and the combined card share one slot, never two dialogs.
	await page.getByRole('button', { name: /^Continue with report\.pdf in another tool$/ }).click();
	await page.getByRole('dialog').waitFor({ timeout: 15_000 });
	check('chain/combined: a row result chains too', true);
	await mergedContinue.click();
	check(
		'chain/combined: only one chooser is ever open',
		(await page.getByRole('dialog').count()) === 1,
		`${await page.getByRole('dialog').count()} dialogs`
	);
	check(
		'chain/combined: the merged PDF offers DOCX and JPG',
		(await page.getByRole('button', { name: /Convert to DOCX/ }).count()) === 1 &&
			(await page.getByRole('button', { name: /Convert to JPG/ }).count()) === 1
	);

	await page.getByRole('button', { name: /Convert to DOCX/ }).click();
	await page.waitForFunction(
		() => location.pathname.replace(/\/$/, '').endsWith('/pdf-to-word'),
		null,
		{ timeout: 15_000 }
	);
	await page.waitForFunction(
		() => document.querySelector('h1')?.textContent?.trim() === 'PDF to Word',
		null,
		{ timeout: 15_000 }
	);
	await page.locator('section ul > li').first().waitFor({ timeout: 15_000 });
	check(
		'chain/combined: the merged PDF lands queued in the chosen tool',
		page.url().includes('/pdf-to-word') && (await page.locator('section ul > li').count()) === 1,
		`${page.url()} with ${await page.locator('section ul > li').count()} file(s)`
	);
}

/* ---------- 5b. Audio routes ---------- */
{
	const file = await convert('mp3-converter', join(FIXTURES, 'tone.wav'), '1 file');
	check('mp3-converter: yields an MP3', file.endsWith('.mp3'), file);
}

{
	if (existsSync(join(FIXTURES, 'clip.mp4'))) {
		const file = await convert('mp4-to-mp3', join(FIXTURES, 'clip.mp4'), '1 file');
		const bytes = await readFile(file);
		check(
			'mp4→mp3: yields MPEG audio frames',
			file.endsWith('.mp3') && (bytes[0] === 0xff || bytes.toString('ascii', 0, 3) === 'ID3'),
			file
		);
	} else {
		console.log('skip  mp4→mp3: clip.mp4 fixture is missing (needs ffmpeg)');
	}
}

/* ---------- 6. Batch of 3 + ZIP ---------- */
{
	await page.goto(`${BASE}/image-converter`, { waitUntil: 'networkidle' });
	const batch = [1, 2, 3].map(() => join(FIXTURES, 'pixel.png'));
	await addFiles(batch);
	await page.waitForSelector('text=3 files');

	await page.getByRole('button', { name: /Convert 3 files/ }).click();
	await page.getByRole('button', { name: 'Download all (3)' }).waitFor({ timeout: 120_000 });
	const zipPromise = page.waitForEvent('download', { timeout: 30_000 });
	await page.getByRole('button', { name: 'Download all (3)' }).click();
	const zipDownload = await zipPromise;
	const zipPath = join(OUT, 'batch.zip');
	await zipDownload.saveAs(zipPath);

	const entries = Object.keys(unzipSync(new Uint8Array(await readFile(zipPath))));
	check('batch: three results in the ZIP', entries.length === 3, entries.join(','));
	check('batch: no duplicate names', new Set(entries).size === 3, entries.join(','));
	check('batch: success summary shown', await page.locator('.alert-success').isVisible());
}

/* ---------- 7. Small files are not subject to an arbitrary count cap ---------- */
{
	await page.goto(`${BASE}/image-converter`, { waitUntil: 'networkidle' });
	const eleven = [];
	for (let index = 0; index < 11; index += 1) {
		const copy = join(OUT, `copy-${index}.png`);
		await copyFile(join(FIXTURES, 'pixel.png'), copy);
		eleven.push(copy);
	}
	await addFiles(eleven);
	await page.waitForTimeout(800);
	check(
		'batch: accepts 11 small files',
		(await page.locator('li:has(.badge-neutral)').count()) >= 11
	);
}

/* ---------- 8. Wrong file type is explained ---------- */
{
	await page.goto(`${BASE}/image-converter`, { waitUntil: 'networkidle' });
	await addFiles(join(FIXTURES, 'report.pdf'));
	await page.waitForSelector('.alert', { timeout: 10_000 });
	const notice = await page.locator('.alert').first().innerText();
	check(
		'validation: rejects a PDF in the image tool',
		notice.includes('.pdf') || notice.includes('PDF'),
		notice
	);
}

/* ---------- 9. Scanned PDF is refused, not silently emptied ---------- */
{
	await page.goto(`${BASE}/pdf-to-word`, { waitUntil: 'networkidle' });
	await addFiles(join(FIXTURES, 'scan.pdf'));
	await page.waitForFunction(
		() => !document.querySelector('button.btn-primary')?.hasAttribute('disabled')
	);
	await page.getByRole('button', { name: /Convert 1 file/ }).click();
	await page.waitForSelector('.badge-danger', { timeout: 30_000 });
	const message = await page.locator('text=/scan|text layer/i').first().innerText();
	check('scan: explains the missing text layer', /scan|text layer/i.test(message), message);
	check(
		'scan: no download offered',
		(await page.locator('button[aria-label^="Download "]').count()) === 0
	);
}

/* ---------- 9b. Nav tool switcher ---------- */
{
	await page.goto(`${BASE}/`, { waitUntil: 'networkidle' });
	const cataloguePaths = await page.evaluate(() =>
		[...document.querySelectorAll('#tools a[href]')].map((element) =>
			new URL(element.href).pathname.replace(/\/+$/, '')
		)
	);

	await page.goto(`${BASE}/audio-converter`, { waitUntil: 'networkidle' });
	const trigger = page.getByRole('button', { name: 'All tools' });
	const panel = page.locator('#tool-switcher-panel');
	check('switcher: the nav offers a tool switcher', await trigger.isVisible());
	check(
		'switcher: starts closed',
		(await trigger.getAttribute('aria-expanded')) === 'false' && (await panel.count()) === 0
	);

	await trigger.click();
	await panel.waitFor({ state: 'visible' });
	check(
		'switcher: opens and reports expanded',
		(await trigger.getAttribute('aria-expanded')) === 'true'
	);
	check(
		'switcher: the filter field takes focus',
		await page.evaluate(() => document.activeElement?.id === 'tool-switcher-input')
	);

	const optionPaths = await page.evaluate(() =>
		[...document.querySelectorAll('#tool-switcher-listbox [role="option"]')].map((element) =>
			new URL(element.getAttribute('href'), location.origin).pathname.replace(/\/+$/, '')
		)
	);
	check(
		'switcher: lists every catalogue tool',
		cataloguePaths.length > 0 && cataloguePaths.every((path) => optionPaths.includes(path)),
		`${optionPaths.length} options / ${cataloguePaths.length} catalogue links`
	);
	const groupLabels = await page.evaluate(() =>
		[...document.querySelectorAll('#tool-switcher-listbox [role="group"]')].map((element) =>
			element.getAttribute('aria-label')
		)
	);
	check(
		'switcher: groups tools by category',
		groupLabels.join(',') === 'Audio,Images,Documents,Developer',
		groupLabels.join(',')
	);
	check(
		'switcher: includes the non-manifest PDF editor route',
		optionPaths.some((path) => path.endsWith('/pdf-editor')),
		optionPaths.filter((path) => path.includes('editor')).join(',')
	);
	check(
		'switcher: adds no competing heading',
		await page.evaluate(
			() =>
				document.querySelectorAll('#tool-switcher-panel h1, #tool-switcher-panel h2').length === 0
		)
	);

	// Click-outside closes. A point below the panel is always outside it.
	await page.mouse.click(20, 700);
	await page.waitForFunction(() => !document.querySelector('#tool-switcher-panel'));
	check('switcher: click-outside closes it', (await panel.count()) === 0);

	// Tab must not leave focus on an option that is no longer visible.
	await trigger.click();
	await panel.waitFor({ state: 'visible' });
	await page.keyboard.press('Tab');
	await page.waitForFunction(() => !document.querySelector('#tool-switcher-panel'));
	check(
		'switcher: Tab closes it and parks focus on the trigger',
		await page.evaluate(() => document.activeElement?.getAttribute('aria-label') === 'All tools')
	);

	// Type-to-filter, then pick a different tool with the mouse.
	await trigger.click();
	await panel.waitFor({ state: 'visible' });
	await page.getByRole('combobox', { name: 'Search tools' }).fill('heic');
	const filtered = await page.evaluate(() =>
		[...document.querySelectorAll('#tool-switcher-listbox [role="option"]')].map(
			(element) => new URL(element.getAttribute('href'), location.origin).pathname
		)
	);
	// "heic" is an input extension of both the HEIC tool and the general image
	// converter, so both survive the filter; nothing unrelated may.
	check(
		'switcher: typing an extension narrows the list',
		filtered.length > 0 &&
			filtered.length < optionPaths.length &&
			filtered.some((path) => path.endsWith('/heic-to-jpg')) &&
			!filtered.some((path) => /audio|mp3|pdf|word|excel/.test(path)),
		filtered.join(', ')
	);
	await page.getByRole('option', { name: /HEIC to JPG/ }).click();
	await page.waitForURL(/\/heic-to-jpg\/?$/, { timeout: 10_000 });
	check(
		'switcher: picking a tool navigates to it',
		page.url().includes('/heic-to-jpg'),
		page.url()
	);
	await page.waitForSelector('h1');
	check('switcher: the panel closes after navigating', (await panel.count()) === 0);

	// A format word that several tools accept keeps them all.
	await page.getByRole('button', { name: 'All tools' }).click();
	await panel.waitFor({ state: 'visible' });
	await page.getByRole('combobox', { name: 'Search tools' }).fill('pdf');
	const pdfOptions = await page.locator('#tool-switcher-listbox [role="option"]').count();
	check('switcher: a shared extension matches every tool', pdfOptions >= 3, String(pdfOptions));

	// Escape closes and restores focus to the trigger.
	await page.keyboard.press('Escape');
	await page.waitForFunction(() => !document.querySelector('#tool-switcher-panel'));
	check('switcher: Escape closes it', (await panel.count()) === 0);
	await page.waitForFunction(
		() => document.activeElement?.getAttribute('aria-label') === 'All tools'
	);
	check(
		'switcher: Escape returns focus to the trigger',
		await page.evaluate(() => document.activeElement?.getAttribute('aria-label') === 'All tools')
	);

	// Keyboard only: open with Enter, move with arrows, commit with Enter.
	await page.getByRole('button', { name: 'All tools' }).focus();
	await page.keyboard.press('Enter');
	await panel.waitFor({ state: 'visible' });
	check(
		'switcher: Enter on the trigger opens the panel',
		await page.evaluate(() => document.activeElement?.id === 'tool-switcher-input')
	);
	const toolSlugs = await page.evaluate(() =>
		[...document.querySelectorAll('#tool-switcher-listbox [role="option"]')].map((element) =>
			(element.getAttribute('id') ?? '').replace('tool-switcher-option-', '')
		)
	);
	await page.keyboard.press('ArrowDown');
	await page.keyboard.press('ArrowDown');
	const activeId = await page.getAttribute('#tool-switcher-input', 'aria-activedescendant');
	const expectedSlug = toolSlugs[2];
	check(
		'switcher: arrows move the active option',
		activeId === `tool-switcher-option-${expectedSlug}`,
		`${activeId ?? '(none)'} vs ${expectedSlug}`
	);
	check(
		'switcher: the active option is marked selected',
		await page.evaluate(
			(id) => document.getElementById(id)?.getAttribute('aria-selected') === 'true',
			activeId
		)
	);
	await page.keyboard.press('ArrowUp');
	check(
		'switcher: ArrowUp walks back',
		(await page.getAttribute('#tool-switcher-input', 'aria-activedescendant')) ===
			`tool-switcher-option-${toolSlugs[1]}`
	);
	await page.keyboard.press('ArrowDown');
	await page.keyboard.press('Enter');
	await page.waitForURL(new RegExp(`/${expectedSlug}/?$`), { timeout: 10_000 });
	check('switcher: Enter opens the active tool', page.url().includes(expectedSlug), page.url());

	// Escape from the trigger reopens the page, not the panel.
	check('switcher: keyboard navigation leaves no panel behind', (await panel.count()) === 0);
}

/* ---------- 9c. Switcher on the smallest viewport ---------- */
{
	const mobile = await context.newPage();
	await mobile.setViewportSize({ width: 375, height: 812 });
	await mobile.goto(`${BASE}/pdf-to-jpg`, { waitUntil: 'networkidle' });
	await mobile.getByRole('button', { name: 'All tools' }).click();
	await mobile.waitForSelector('#tool-switcher-panel');
	const mobileState = await mobile.evaluate(() => {
		const trigger = document.querySelector('button[aria-label="All tools"]');
		const options = [...document.querySelectorAll('#tool-switcher-listbox [role="option"]')];
		return {
			overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
			triggerHeight: Math.round(trigger.getBoundingClientRect().height),
			shortestOption: Math.min(
				...options.map((option) => Math.round(option.getBoundingClientRect().height))
			),
			panelRight: Math.round(
				document.querySelector('#tool-switcher-panel').getBoundingClientRect().right
			)
		};
	});
	check(
		'switcher/mobile: no horizontal overflow when open',
		mobileState.overflow <= 1,
		`${mobileState.overflow}px`
	);
	check(
		'switcher/mobile: panel stays inside 375px',
		mobileState.panelRight <= 375,
		`${mobileState.panelRight}px`
	);
	check(
		'switcher/mobile: trigger is a 44px target',
		mobileState.triggerHeight >= 44,
		`${mobileState.triggerHeight}px`
	);
	check(
		'switcher/mobile: every option is a 44px target',
		mobileState.shortestOption >= 44,
		`${mobileState.shortestOption}px`
	);

	await mobile.keyboard.press('Escape');
	await mobile.waitForFunction(() => !document.querySelector('#tool-switcher-panel'));
	check('switcher/mobile: Escape closes the panel', true);

	// The same switcher is reachable from the home page, where the nav links show.
	await mobile.goto(`${BASE}/`, { waitUntil: 'networkidle' });
	await mobile.getByRole('button', { name: 'All tools' }).click();
	await mobile.waitForSelector('#tool-switcher-panel');
	await mobile.getByRole('combobox', { name: 'Search tools' }).fill('word');
	await mobile.getByRole('option', { name: /Word to PDF/ }).click();
	await mobile.waitForURL(/\/word-to-pdf\/?$/, { timeout: 10_000 });
	check(
		'switcher/mobile: filters and navigates from the home page',
		mobile.url().includes('/word-to-pdf')
	);
	await mobile.close();
}

/* ---------- 10. Theme toggle + dark mode parity ---------- */
{
	await page.goto(`${BASE}/`, { waitUntil: 'networkidle' });
	const before = await page.evaluate(() => document.documentElement.dataset.theme);
	await page.getByRole('button', { name: /Switch to (dark|light) mode/ }).click();
	const after = await page.evaluate(() => document.documentElement.dataset.theme);
	check('theme: toggles', before !== after, `${before} → ${after}`);
}

/* ---------- 11. Privacy: no request ever carries a file ---------- */
{
	check('privacy: no non-GET requests', nonGetRequests.length === 0, nonGetRequests.join(', '));
	check(
		'privacy: no request body anywhere',
		requestsWithBody.length === 0,
		requestsWithBody.join(', ')
	);
	const thirdParty = await page.evaluate(() =>
		performance
			.getEntriesByType('resource')
			.map((entry) => entry.name)
			.filter((name) => !name.startsWith(location.origin))
	);
	check('privacy: no third-party resources', thirdParty.length === 0, thirdParty.join(', '));
}

/* ---------- 12. PWA: manifest, service worker, offline conversion ---------- */
{
	await page.goto(`${BASE}/`, { waitUntil: 'networkidle' });
	const manifestHref = await page.getAttribute('link[rel="manifest"]', 'href');
	check('pwa: manifest is linked', Boolean(manifestHref), manifestHref ?? 'missing');
	const manifest = manifestHref
		? await (await fetch(new URL(manifestHref, page.url()))).json()
		: {};
	check(
		'pwa: manifest starts at the base path',
		manifest.name && manifest.start_url === './' && manifest.scope === './',
		JSON.stringify({ start_url: manifest.start_url, scope: manifest.scope })
	);
	const sizes = (manifest.icons ?? []).map((icon) => icon.sizes);
	check(
		'pwa: manifest has 192 and 512 icons',
		['192x192', '512x512'].every((size) => sizes.includes(size)),
		sizes.join(', ')
	);
	check(
		'pwa: manifest has maskable icons',
		(manifest.icons ?? []).some((icon) => icon.purpose === 'maskable')
	);
	check(
		'pwa: theme colour is declared',
		(await page.getAttribute('meta[name="theme-color"]', 'content')) === '#1a6fe0'
	);

	await page.goto(`${BASE}/image-converter`, { waitUntil: 'networkidle' });
	await page.evaluate(() => navigator.serviceWorker.ready.then(() => true));
	await page.waitForFunction(() => Boolean(navigator.serviceWorker.controller), null, {
		timeout: 20_000
	});
	check('pwa: service worker controls the page', true);
	const cacheKeys = await page.evaluate(() => caches.keys());
	check(
		'pwa: shell cache is versioned',
		cacheKeys.some((key) => key.startsWith('converty-shell-')),
		cacheKeys.join(', ')
	);
	const shellHasPage = await page.evaluate(async () => {
		const key = (await caches.keys()).find((name) => name.startsWith('converty-shell-'));
		if (!key) return false;
		const cache = await caches.open(key);
		return (await cache.keys()).some((request) => /\/split-pdf\/?$/.test(request.url));
	});
	check('pwa: every page is precached', shellHasPage);

	// One online conversion warms the image family's chunks in the runtime cache.
	await convert('image-converter', join(FIXTURES, 'pixel.png'), '1 file');
	await page.waitForTimeout(1_500);
	const cachedBytes = await page.evaluate(async () => {
		let total = 0;
		for (const key of await caches.keys()) {
			const cache = await caches.open(key);
			for (const request of await cache.keys()) {
				const response = await cache.match(request);
				total += response ? (await response.clone().blob()).size : 0;
			}
		}
		return total;
	});
	check(
		'pwa: cache stays under the 50 MB cap',
		cachedBytes < 50 * 1024 * 1024,
		`${Math.round(cachedBytes / 1024)} KB`
	);

	await context.setOffline(true);
	await page.reload({ waitUntil: 'domcontentloaded' });
	await page.waitForSelector('h1');
	check(
		'pwa: offline indicator is shown',
		await page
			.getByText('Offline — tools you have already opened keep working.')
			.isVisible()
			.catch(() => false)
	);
	const offlineHeading = await page.locator('h1').innerText();
	check('pwa: visited tool loads offline', offlineHeading.length > 0, offlineHeading);
	await addFiles(join(FIXTURES, 'pixel.png'));
	await page.getByRole('button', { name: /Convert 1 file/ }).click();
	await page.waitForSelector('.alert-success', { timeout: 120_000 });
	check(
		'pwa: conversion works offline',
		await page
			.locator('button[aria-label^="Download "]')
			.first()
			.isVisible()
			.catch(() => false)
	);
	await context.setOffline(false);
}

/* ---------- Developer data tools (JSON, YAML, CSV, TOML) ---------- */
{
	// UniversalDrop routes sample.yaml to OutputChooser -> /json-yaml with preselected direction.
	await page.goto(`${BASE}/`, { waitUntil: 'networkidle' });
	await page.setInputFiles('input[type=file]', join(FIXTURES, 'sample.yaml'));
	await page.getByRole('dialog').waitFor({ timeout: 15_000 });
	check(
		'universal: sample.yaml offers JSON and TOML',
		(await page.getByRole('button', { name: /Convert to JSON/ }).count()) === 1 &&
			(await page.getByRole('button', { name: /Convert to TOML/ }).count()) === 1
	);
	await page.getByRole('button', { name: /Convert to JSON/ }).click();
	await page.waitForURL((url) => url.pathname.includes('/json-yaml'), { timeout: 15_000 });
	await page.waitForFunction(
		() => (document.querySelector('#dev-output-editor')?.value ?? '').includes('"service"'),
		{ timeout: 15_000 }
	);
	check('dev/json-yaml: handoff converts YAML to JSON', true);

	// Syntax error highlights line & column on json-formatter.
	await page.goto(`${BASE}/json-formatter`, { waitUntil: 'networkidle' });
	await page.fill('#dev-input-editor', '{\n  "a": 1,\n  "b": bad\n}');
	await page.getByRole('button', { name: 'Format JSON' }).click();
	await page.locator('#dev-error-banner').waitFor({ timeout: 10_000 });
	const bannerText = await page.locator('#dev-error-banner').innerText();
	check(
		'dev/json-formatter: syntax error reports line 3',
		/line 3/i.test(bannerText),
		bannerText.slice(0, 80)
	);

	// 500 KB JSON runs in the dev-data worker without fallback.
	const fallbacksBefore = await page.evaluate(() => window.__workerFallbacks ?? 0);
	const largeJson = await readFile(join(FIXTURES, 'large.json'), 'utf8');
	await page.fill('#dev-input-editor', largeJson);
	await page.getByRole('button', { name: 'Format JSON' }).click();
	await page.getByText('Processed in worker').waitFor({ timeout: 15_000 });
	const fallbacksAfter = await page.evaluate(() => window.__workerFallbacks ?? 0);
	check(
		'dev/json-formatter: 500 KB payload runs in worker without fallback',
		fallbacksAfter === fallbacksBefore,
		`${fallbacksBefore} -> ${fallbacksAfter}`
	);

	// Privacy: localStorage stores options only, never pasted payload text.
	const storageKeys = await page.evaluate(() =>
		Object.entries(localStorage).map(([k, v]) => `${k}=${v}`)
	);
	check(
		'dev/privacy: localStorage contains no pasted payload',
		storageKeys.every((entry) => !entry.includes('record-1'))
	);

	// Quick smoke visit on the remaining dev routes.
	for (const [slug, action] of [
		['yaml-formatter', 'Format YAML'],
		['json-csv', 'Convert'],
		['toml-converter', 'Convert'],
		['base64', 'Convert'],
		['url-parser', 'Run'],
		['jwt-decoder', 'Decode JWT'],
		['hash-generator', 'Compute hash'],
		['uuid-generator', 'Generate'],
		['json-to-ts', 'Generate']
	]) {
		await page.goto(`${BASE}/${slug}`, { waitUntil: 'networkidle' });
		await page.getByRole('button', { name: 'Sample' }).click();
		await page.getByRole('button', { name: action }).click();
		await page.waitForFunction(
			() => (document.querySelector('#dev-output-editor')?.value ?? '').length > 10,
			{ timeout: 15_000 }
		);
		check(`dev/${slug}: sample converts locally`, true);
	}

	// Wave 3: semantic diff & regex tester (worker + ReDoS guard).
	await page.goto(`${BASE}/data-diff`, { waitUntil: 'networkidle' });
	await page.getByRole('button', { name: 'Sample' }).click();
	await page.getByText(/differences found/i).waitFor({ timeout: 10_000 });
	check('dev/data-diff: sample compares semantically', true);

	await page.goto(`${BASE}/regex-tester`, { waitUntil: 'networkidle' });
	await page.getByRole('button', { name: 'Sample' }).click();
	await page.getByText(/4 matches/i).waitFor({ timeout: 10_000 });
	check('dev/regex-tester: sample matches in worker', true);
}

check(
	'console: no uncaught errors',
	consoleErrors.length === 0,
	consoleErrors.slice(0, 3).join(' | ')
);

await browser.close();
server.close();

const failed = results.filter((result) => !result.ok);
console.log(`\n${results.length - failed.length}/${results.length} checks passed`);
if (failed.length > 0) {
	console.log('failures:', failed.map((result) => result.name).join(', '));
	process.exitCode = 1;
}
