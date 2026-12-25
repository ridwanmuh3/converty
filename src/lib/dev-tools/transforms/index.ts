import type { DevTransformInput, DevTransformResult } from '../types';
import { transformBase64 } from './base64';
import { transformJsonCsv } from './csv';
import { transformHashGenerator } from './hash';
import { transformJson } from './json';
import { transformJsonToTs } from './json-to-ts';
import { transformJwtDecoder } from './jwt';
import { MAX_TEXT_BYTES, utf8Bytes } from './shared';
import { transformTomlConverter } from './toml';
import { transformUrlParser } from './url';
import { transformUuidGenerator } from './uuid';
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
		case 'base64':
			return transformBase64(request.input, request.options);
		case 'url-parser':
			return transformUrlParser(request.input, request.options);
		case 'jwt-decoder':
			return transformJwtDecoder(request.input, request.options);
		case 'hash-generator':
			return transformHashGenerator(request.input, request.options);
		case 'uuid-generator':
			return transformUuidGenerator(request.input, request.options);
		case 'json-to-ts':
			return transformJsonToTs(request.input, request.options);
	}
}

export { MAX_TEXT_BYTES, WORKER_THRESHOLD_BYTES, utf8Bytes } from './shared';
