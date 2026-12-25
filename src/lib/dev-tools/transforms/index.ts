import type { DevTransformInput, DevTransformResult } from '../types';
import { transformJsonCsv } from './csv';
import { transformJson } from './json';
import { MAX_TEXT_BYTES, utf8Bytes } from './shared';
import { transformTomlConverter } from './toml';
import { transformJsonYaml, transformYamlFormat } from './yaml';

export async function runDevTransform(request: DevTransformInput): Promise<DevTransformResult> {
	if (utf8Bytes(request.input) > MAX_TEXT_BYTES) {
		return {
			ok: false,
			output: '',
			outputExt: 'txt',
			outputMime: 'text/plain',
			notices: [],
			error: {
				message: `Input exceeds the ${MAX_TEXT_BYTES / 1024 / 1024} MB text limit.`
			}
		};
	}

	switch (request.slug) {
		case 'json-formatter':
			return transformJson(request.input, request.options, request.action ?? 'format');
		case 'yaml-formatter':
			return transformYamlFormat(request.input, request.options);
		case 'json-yaml':
			return transformJsonYaml(request.input, request.options);
		case 'json-csv':
			return transformJsonCsv(request.input, request.options);
		case 'toml-converter':
			return transformTomlConverter(request.input, request.options);
	}
}

export { MAX_TEXT_BYTES, WORKER_THRESHOLD_BYTES, utf8Bytes } from './shared';
