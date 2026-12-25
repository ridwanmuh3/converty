import { runDevTransform } from '#lib/dev-tools/transforms';
import type { DevTransformInput, DevTransformResult } from '#lib/dev-tools/types';

interface DevWorkerRequest {
	id: number;
	payload: DevTransformInput;
}

interface DevWorkerResponse {
	id: number;
	result: DevTransformResult;
}

self.addEventListener('message', async (event: MessageEvent<DevWorkerRequest>) => {
	const { id, payload } = event.data;
	let result: DevTransformResult;
	try {
		result = await runDevTransform(payload);
	} catch (err) {
		result = {
			ok: false,
			output: '',
			outputExt: 'txt',
			outputMime: 'text/plain',
			notices: [],
			error: {
				message: err instanceof Error ? err.message : 'Unexpected transformation error.'
			}
		};
	}
	const reply: DevWorkerResponse = { id, result };
	self.postMessage(reply);
});
