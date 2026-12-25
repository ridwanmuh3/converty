import { runRegexMatch, type RegexTestResult } from '#lib/dev-tools/transforms/regex';

interface RegexWorkerRequest {
	id: number;
	pattern: string;
	flags: string;
	text: string;
}

interface RegexWorkerResponse {
	id: number;
	result: RegexTestResult;
}

self.addEventListener('message', (event: MessageEvent<RegexWorkerRequest>) => {
	const { id, pattern, flags, text } = event.data;
	const result = runRegexMatch(pattern, flags, text);
	const reply: RegexWorkerResponse = { id, result };
	self.postMessage(reply);
});
