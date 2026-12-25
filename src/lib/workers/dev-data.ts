import type { DevTransformInput, DevTransformResult } from '#lib/dev-tools/types';

interface PendingCall {
	resolve: (result: DevTransformResult) => void;
	reject: (reason: unknown) => void;
}

let worker: Worker | null = null;
let sequence = 0;
const pending = new Map<number, PendingCall>();

function noteFallback(reason: string): void {
	const scope = globalThis as typeof globalThis & {
		__workerFallbacks?: number;
		__workerFallbackReasons?: string[];
	};
	scope.__workerFallbacks = (scope.__workerFallbacks ?? 0) + 1;
	scope.__workerFallbackReasons = [...(scope.__workerFallbackReasons ?? []), reason].slice(-4);
}

function getWorker(): Worker {
	if (worker) return worker;
	worker = new Worker(new URL('./entries/dev-data.worker.ts', import.meta.url), {
		type: 'module'
	});
	worker.addEventListener(
		'message',
		(event: MessageEvent<{ id: number; result: DevTransformResult }>) => {
			const call = pending.get(event.data.id);
			if (!call) return;
			pending.delete(event.data.id);
			call.resolve(event.data.result);
		}
	);
	worker.addEventListener('error', (event) => {
		const err = new Error(event.message || 'Dev-data worker failed.');
		for (const [id, call] of pending.entries()) {
			pending.delete(id);
			call.reject(err);
		}
		worker?.terminate();
		worker = null;
	});
	return worker;
}

export async function runInDevWorker(
	payload: DevTransformInput,
	fallback: (input: DevTransformInput) => Promise<DevTransformResult>
): Promise<DevTransformResult> {
	if (typeof Worker === 'undefined') {
		noteFallback('worker-unavailable');
		return fallback(payload);
	}

	const id = (sequence += 1);
	try {
		const instance = getWorker();
		return await new Promise<DevTransformResult>((resolve, reject) => {
			pending.set(id, { resolve, reject });
			instance.postMessage({ id, payload });
		});
	} catch (err) {
		noteFallback(err instanceof Error ? err.message : 'dev-data-worker-error');
		return fallback(payload);
	}
}

export function disposeDevWorker(): void {
	for (const call of pending.values()) {
		call.reject(new DOMException('Worker disposed', 'AbortError'));
	}
	pending.clear();
	worker?.terminate();
	worker = null;
}
