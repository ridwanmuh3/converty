import { runInDevWorker } from '#lib/workers/dev-data';
import { runDevTransform, WORKER_THRESHOLD_BYTES, utf8Bytes } from './transforms';
import type { DevTransformInput, DevTransformResult } from './types';

/**
 * Runs small payloads synchronously for zero-latency typing, and routes payloads
 * at or above 100 KB through the dedicated dev-data worker so the main thread
 * stays responsive.
 */
export async function executeDevTransform(
	payload: DevTransformInput
): Promise<{ result: DevTransformResult; usedWorker: boolean }> {
	const bytes = utf8Bytes(payload.input);
	if (bytes >= WORKER_THRESHOLD_BYTES) {
		const result = await runInDevWorker(payload, runDevTransform);
		return { result, usedWorker: true };
	}
	const result = await runDevTransform(payload);
	return { result, usedWorker: false };
}

export { disposeDevWorker } from '#lib/workers/dev-data';
export { MAX_TEXT_BYTES, utf8Bytes } from './transforms';
