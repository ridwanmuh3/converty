import type { Fidelity } from '#lib/core/types';
import type { ToolOption } from '#lib/tools/types';

export type DevToolSlug =
	| 'json-formatter'
	| 'yaml-formatter'
	| 'json-yaml'
	| 'json-csv'
	| 'toml-converter'
	| 'base64'
	| 'url-parser'
	| 'jwt-decoder'
	| 'hash-generator'
	| 'uuid-generator'
	| 'json-to-ts';

export type DevFormat = 'json' | 'yaml' | 'csv' | 'toml';

export interface DiagnosticError {
	message: string;
	line?: number;
	column?: number;
	snippet?: string;
}

export interface DevTransformResult {
	ok: boolean;
	output: string;
	outputExt: string;
	outputMime: string;
	notices: string[];
	error?: DiagnosticError;
}

export interface DevTransformInput {
	slug: DevToolSlug;
	input: string;
	options: Record<string, string>;
	/** Optional action override, e.g. 'minify' or 'validate' on json-formatter. */
	action?: 'format' | 'minify' | 'validate';
}

export interface DevToolDef {
	slug: DevToolSlug;
	name: string;
	shortName: string;
	tagline: string;
	description: string;
	inputExtensions: string[];
	acceptAttr: string;
	outputExt: string;
	outputMime: string;
	outputLabel: string;
	inputLabel: string;
	bidirectional: boolean;
	/** Option key that toggles direction when bidirectional (e.g. 'direction'). */
	directionKey?: string;
	primaryActionLabel: string;
	supportsMinify?: boolean;
	fidelity: Fidelity;
	fidelityTitle: string;
	fidelityNote: string;
	limitations: string[];
	options: ToolOption[];
	sample: string;
	searchTerms: string[];
}
