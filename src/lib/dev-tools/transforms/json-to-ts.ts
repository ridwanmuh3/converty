import type { DevTransformResult } from '../types';
import { parseJsonError } from './json';

function toPascalCase(name: string): string {
	const cleaned = name
		.replace(/[^a-zA-Z0-9]+/g, ' ')
		.trim()
		.split(/\s+/)
		.filter(Boolean)
		.map((part) => part[0].toUpperCase() + part.slice(1))
		.join('');
	if (!cleaned) return 'Item';
	return /^[0-9]/.test(cleaned) ? `T${cleaned}` : cleaned;
}

function formatKey(key: string): string {
	return /^[a-zA-Z_$][a-zA-Z0-9_$]*$/.test(key) ? key : JSON.stringify(key);
}

function inferTsType(
	value: unknown,
	suggestedName: string,
	interfaces: Map<string, string>,
	options: { optionalNulls: boolean; exportAll: boolean }
): string {
	if (value === null) return 'null';
	if (typeof value === 'string') return 'string';
	if (typeof value === 'number') return 'number';
	if (typeof value === 'boolean') return 'boolean';

	if (Array.isArray(value)) {
		if (value.length === 0) return 'unknown[]';
		const itemTypes = new Set<string>();
		let mergedObj: Record<string, unknown> | null = null;
		let allObjects = true;

		for (const item of value) {
			if (item !== null && typeof item === 'object' && !Array.isArray(item)) {
				mergedObj = mergedObj ?? {};
				for (const [k, v] of Object.entries(item as Record<string, unknown>)) {
					if (!(k in mergedObj) || mergedObj[k] === null) mergedObj[k] = v;
				}
			} else {
				allObjects = false;
				itemTypes.add(inferTsType(item, suggestedName, interfaces, options));
			}
		}

		if (mergedObj) {
			itemTypes.add(inferTsType(mergedObj, suggestedName, interfaces, options));
		}

		const union = [...itemTypes].sort();
		if (union.length === 1) return `${union[0]}[]`;
		return allObjects ? `(${union.join(' | ')})[]` : `Array<${union.join(' | ')}>`;
	}

	if (typeof value === 'object') {
		const record = value as Record<string, unknown>;
		const typeName = toPascalCase(suggestedName);
		const prefix = options.exportAll ? 'export ' : '';
		const lines: string[] = [];

		for (const [key, val] of Object.entries(record)) {
			const childType = inferTsType(val, `${typeName}${toPascalCase(key)}`, interfaces, options);
			const isOptional = options.optionalNulls && val === null;
			const finalType = isOptional ? `${childType} | undefined` : childType;
			lines.push(`  ${formatKey(key)}${isOptional ? '?' : ''}: ${finalType};`);
		}

		const body = lines.length > 0 ? `{\n${lines.join('\n')}\n}` : '{}';
		interfaces.set(typeName, `${prefix}interface ${typeName} ${body}`);
		return typeName;
	}

	return 'unknown';
}

function inferJsonSchema(value: unknown): Record<string, unknown> {
	if (value === null) return { type: 'null' };
	if (typeof value === 'string') return { type: 'string' };
	if (typeof value === 'boolean') return { type: 'boolean' };
	if (typeof value === 'number') {
		return { type: Number.isInteger(value) ? 'integer' : 'number' };
	}

	if (Array.isArray(value)) {
		if (value.length === 0) return { type: 'array', items: {} };
		const schemas = value.map((item) => inferJsonSchema(item));
		const unique = new Map<string, Record<string, unknown>>();
		for (const schema of schemas) {
			unique.set(JSON.stringify(schema), schema);
		}
		if (unique.size === 1) {
			return { type: 'array', items: schemas[0] };
		}
		return { type: 'array', items: { anyOf: [...unique.values()] } };
	}

	if (typeof value === 'object') {
		const record = value as Record<string, unknown>;
		const properties: Record<string, unknown> = {};
		const required: string[] = [];
		for (const [key, val] of Object.entries(record)) {
			properties[key] = inferJsonSchema(val);
			if (val !== null) required.push(key);
		}
		return {
			type: 'object',
			properties,
			...(required.length > 0 ? { required } : {})
		};
	}

	return {};
}

export function transformJsonToTs(
	input: string,
	options: Record<string, string>
): DevTransformResult {
	if (!input.trim()) {
		return {
			ok: false,
			output: '',
			outputExt: 'ts',
			outputMime: 'text/plain',
			notices: [],
			error: { message: 'Input is empty. Paste JSON to generate types or a schema.' }
		};
	}

	let parsed: unknown;
	try {
		parsed = JSON.parse(input);
	} catch (err) {
		return {
			ok: false,
			output: '',
			outputExt: 'ts',
			outputMime: 'text/plain',
			notices: [],
			error: parseJsonError(input, err)
		};
	}

	const format = options.format ?? 'ts';
	if (format === 'schema') {
		const schema = {
			$schema: 'https://json-schema.org/draft/2020-12/schema',
			title: 'Root',
			...inferJsonSchema(parsed)
		};
		return {
			ok: true,
			output: JSON.stringify(schema, null, 2),
			outputExt: 'json',
			outputMime: 'application/json',
			notices: ['Inferred schema from a single sample payload; review required/optional fields.']
		};
	}

	const exportAll = (options.exportAll ?? 'on') === 'on';
	const optionalNulls = (options.optionalNulls ?? 'on') === 'on';
	const interfaces = new Map<string, string>();
	const rootType = inferTsType(parsed, 'Root', interfaces, { exportAll, optionalNulls });
	const output =
		interfaces.size > 0 && (rootType === 'Root' || Array.isArray(parsed))
			? [
					...(Array.isArray(parsed)
						? [`${exportAll ? 'export ' : ''}type Root = ${rootType};`]
						: []),
					...[...interfaces.values()].reverse()
				].join('\n\n')
			: `${exportAll ? 'export ' : ''}type Root = ${rootType};`;

	return {
		ok: true,
		output,
		outputExt: 'ts',
		outputMime: 'text/plain',
		notices: []
	};
}
