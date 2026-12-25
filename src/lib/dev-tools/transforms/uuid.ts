import type { DevTransformResult } from '../types';

const CROCKFORD = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';

function randomBytes(length: number): Uint8Array {
	const out = new Uint8Array(length);
	crypto.getRandomValues(out);
	return out;
}

function formatUuid(bytes: Uint8Array): string {
	const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
	return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20, 32)}`;
}

/** RFC 9562 UUIDv4 (random). */
function generateUuidV4(): string {
	if (typeof crypto.randomUUID === 'function') return crypto.randomUUID();
	const bytes = randomBytes(16);
	bytes[6] = (bytes[6] & 0x0f) | 0x40;
	bytes[8] = (bytes[8] & 0x3f) | 0x80;
	return formatUuid(bytes);
}

/** RFC 9562 UUIDv7 (Unix ms timestamp + random). */
function generateUuidV7(nowMs = Date.now()): string {
	const bytes = randomBytes(16);
	let ts = BigInt(nowMs);
	for (let i = 5; i >= 0; i -= 1) {
		bytes[i] = Number(ts & 0xffn);
		ts >>= 8n;
	}
	bytes[6] = (bytes[6] & 0x0f) | 0x70; // version 7
	bytes[8] = (bytes[8] & 0x3f) | 0x80; // variant 10xx
	return formatUuid(bytes);
}

/** Crockford Base32 26-char ULID (48-bit ms timestamp + 80-bit random). */
function generateUlid(nowMs = Date.now()): string {
	let ts = nowMs;
	let timePart = '';
	for (let i = 0; i < 10; i += 1) {
		timePart = CROCKFORD[ts % 32] + timePart;
		ts = Math.floor(ts / 32);
	}
	const rand = randomBytes(10);
	let value = 0n;
	for (const b of rand) {
		value = (value << 8n) | BigInt(b);
	}
	let randPart = '';
	for (let i = 0; i < 16; i += 1) {
		randPart = CROCKFORD[Number(value & 31n)] + randPart;
		value >>= 5n;
	}
	return timePart + randPart;
}

export function transformUuidGenerator(
	input: string,
	options: Record<string, string>
): DevTransformResult {
	const type = options.type ?? 'v4';
	const upper = options.case === 'upper';
	const rawCount = Number(input.trim() || options.count || 10);
	const count = Number.isFinite(rawCount) ? Math.min(500, Math.max(1, Math.floor(rawCount))) : 10;

	const notices: string[] = [];
	if (Number.isFinite(rawCount) && rawCount > 500) {
		notices.push('Count was capped at 500 identifiers per run.');
	}

	const now = Date.now();
	const values: string[] = [];
	for (let i = 0; i < count; i += 1) {
		let id: string;
		if (type === 'v7') id = generateUuidV7(now);
		else if (type === 'ulid') id = generateUlid(now);
		else id = generateUuidV4();
		values.push(upper ? id.toUpperCase() : id.toLowerCase());
	}

	return {
		ok: true,
		output: values.join('\n'),
		outputExt: 'txt',
		outputMime: 'text/plain',
		notices
	};
}
