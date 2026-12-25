import { runRegexMatch, type RegexTestResult } from '#lib/dev-tools/transforms/regex';

const TIMEOUT_MS = 1500;

let worker: Worker | null = null;
let sequence = 0;

function spawnWorker(): Worker {
	return new Worker(new URL('./entries/regex.worker.ts', import.meta.url), { type: 'module' });
}

/**
 * Executes a regex inside a dedicated worker with a hard timeout. If a pattern
 * triggers catastrophic backtracking (ReDoS), the worker is terminated so the
 * browser tab stays responsive.
 */
export function testRegexSafely(
	pattern: string,
	flags: string,
	text: string
): Promise<RegexTestResult> {
	if (typeof Worker === 'undefined') {
		return Promise.resolve(runRegexMatch(pattern, flags, text));
	}

	const id = (sequence += 1);
	if (!worker) {
		worker = spawnWorker();
	}
	const active = worker;

	return new Promise<RegexTestResult>((resolve) => {
		const timer = setTimeout(() => {
			cleanup();
			active.terminate();
			if (worker === active) worker = null;
			resolve({
				ok: false,
				matches: [],
				truncated: false,
				timedOut: true,
				error: `Timed out after ${TIMEOUT_MS} ms (possible catastrophic backtracking / ReDoS).`
			});
		}, TIMEOUT_MS);

		const onMessage = (event: MessageEvent<{ id: number; result: RegexTestResult }>) => {
			if (event.data.id !== id) return;
			cleanup();
			resolve(event.data.result);
		};

		const onError = (event: ErrorEvent) => {
			cleanup();
			active.terminate();
			if (worker === active) worker = null;
			resolve({
				ok: false,
				matches: [],
				truncated: false,
				error: event.message || 'Regex worker error.'
			});
		};

		const cleanup = () => {
			clearTimeout(timer);
			active.removeEventListener('message', onMessage);
			active.removeEventListener('error', onError);
		};

		active.addEventListener('message', onMessage);
		active.addEventListener('error', onError);
		active.postMessage({ id, pattern, flags, text });
	});
}

export function disposeRegexWorker(): void {
	worker?.terminate();
	worker = null;
}
