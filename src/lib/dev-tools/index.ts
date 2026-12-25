import { TOOLS } from '#lib/tools';
import base64Tool from './defs/base64';
import hashGenerator from './defs/hash-generator';
import jsonCsv from './defs/json-csv';
import jsonFormatter from './defs/json-formatter';
import jsonToTs from './defs/json-to-ts';
import jsonYaml from './defs/json-yaml';
import jwtDecoder from './defs/jwt-decoder';
import tomlConverter from './defs/toml-converter';
import urlParser from './defs/url-parser';
import uuidGenerator from './defs/uuid-generator';
import yamlFormatter from './defs/yaml-formatter';
import type { DevToolDef } from './types';

export const DEV_TOOLS: DevToolDef[] = [
	jsonFormatter,
	yamlFormatter,
	jsonYaml,
	jsonCsv,
	tomlConverter,
	base64Tool,
	urlParser,
	jwtDecoder,
	hashGenerator,
	uuidGenerator,
	jsonToTs
];

export function validateDevManifest(tools: DevToolDef[]): void {
	const reserved = new Set([...TOOLS.map((t) => t.slug), 'pdf-editor']);
	const seen = new Set<string>();

	for (const tool of tools) {
		if (seen.has(tool.slug)) {
			throw new Error(`Duplicate dev tool slug detected: ${tool.slug}`);
		}
		if (reserved.has(tool.slug)) {
			throw new Error(`Dev tool slug collides with existing route: ${tool.slug}`);
		}
		seen.add(tool.slug);

		if (!tool.name.trim() || !tool.shortName.trim() || !tool.tagline.trim()) {
			throw new Error(`Dev tool ${tool.slug} is missing name, shortName, or tagline.`);
		}
		if (!tool.sample.trim()) {
			throw new Error(`Dev tool ${tool.slug} must provide a non-empty sample payload.`);
		}
		if (tool.limitations.length === 0) {
			throw new Error(`Dev tool ${tool.slug} must specify at least one limitation.`);
		}
		for (const opt of tool.options) {
			if (opt.type === 'select') {
				if (!opt.choices || opt.choices.length === 0) {
					throw new Error(`Dev tool ${tool.slug} option "${opt.key}" has no choices.`);
				}
				if (!opt.choices.some((c) => c.value === opt.defaultValue)) {
					throw new Error(
						`Dev tool ${tool.slug} option "${opt.key}" defaultValue "${opt.defaultValue}" is not in choices.`
					);
				}
			}
		}
	}
}

validateDevManifest(DEV_TOOLS);

export function getDevTool(slug: string): DevToolDef | undefined {
	return DEV_TOOLS.find((tool) => tool.slug === slug);
}

export * from './types';
