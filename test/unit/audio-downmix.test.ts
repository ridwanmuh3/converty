import { describe, expect, it } from 'vitest';
import { OUTPUT } from '#lib/core/limits';
import {
	BITRATE_CHOICES,
	CENTRE_GAIN,
	SURROUND_GAIN,
	clampSampleRate,
	downmixInterleaved,
	downmixPlanar,
	parseBitrateKbps
} from '#lib/pipelines/audio-downmix';

const close = (a: number, b: number) => Math.abs(a - b) < 1e-6;

describe('clampSampleRate', () => {
	it('keeps a representable rate untouched', () => {
		expect(clampSampleRate(44_100)).toBe(44_100);
		expect(clampSampleRate(48_000)).toBe(48_000);
	});

	it('clamps above the encoder ceiling', () => {
		expect(clampSampleRate(96_000)).toBe(48_000);
	});

	it('clamps below the encoder floor', () => {
		expect(clampSampleRate(100)).toBe(8_000);
	});

	it('falls back to 48 kHz for garbage instead of NaN', () => {
		expect(clampSampleRate(Number.NaN)).toBe(48_000);
		expect(clampSampleRate(0)).toBe(48_000);
	});
});

describe('parseBitrateKbps', () => {
	it('accepts every offered choice', () => {
		for (const choice of BITRATE_CHOICES) {
			expect(parseBitrateKbps(String(choice))).toBe(choice);
		}
	});

	it('falls back to the documented default for anything else', () => {
		expect(parseBitrateKbps('129')).toBe(OUTPUT.mp3BitrateKbps);
		expect(parseBitrateKbps(undefined)).toBe(OUTPUT.mp3BitrateKbps);
		expect(parseBitrateKbps('loud')).toBe(OUTPUT.mp3BitrateKbps);
	});
});

describe('downmixPlanar', () => {
	it('keeps mono single-channel and does not duplicate it', () => {
		const mono = new Float32Array([0.5, -0.5]);
		const mix = downmixPlanar([mono], 2);
		expect(mix.left).toBe(mono);
		expect(mix.right).toBeNull();
	});

	it('leaves stereo alone', () => {
		const left = new Float32Array([0.25]);
		const right = new Float32Array([-0.25]);
		const mix = downmixPlanar([left, right], 1);
		expect(mix.left).toBe(left);
		expect(mix.right).toBe(right);
	});

	it('folds the centre channel into both sides at -3 dB', () => {
		const [left, right, centre] = [
			new Float32Array([0]),
			new Float32Array([0]),
			new Float32Array([1])
		];
		const mix = downmixPlanar([left, right, centre], 1);
		expect(close(mix.left![0], CENTRE_GAIN)).toBe(true);
		expect(close(mix.right![0], CENTRE_GAIN)).toBe(true);
	});

	it('folds the surrounds into their own side only', () => {
		const channels = [
			new Float32Array([0]),
			new Float32Array([0]),
			new Float32Array([0]),
			new Float32Array([1]), // LFE is intentionally dropped
			new Float32Array([1]), // left surround
			new Float32Array([0.4]) // right surround
		];
		const mix = downmixPlanar(channels, 1);
		expect(close(mix.left![0], SURROUND_GAIN)).toBe(true);
		expect(close(mix.right![0], 0.4 * SURROUND_GAIN)).toBe(true);
	});

	it('clamps rather than wrapping when the sum exceeds full scale', () => {
		const loud = new Float32Array([1]);
		const mix = downmixPlanar([loud, loud, loud, loud, loud, loud], 1);
		expect(mix.left![0]).toBe(1);
		expect(mix.right![0]).toBe(1);
	});
});

describe('downmixInterleaved', () => {
	it('reads mono frames without padding', () => {
		const mix = downmixInterleaved(new Float32Array([0.1, 0.2, 0.3]), 3, 1);
		expect([...mix.left].map((value) => expect.closeTo(value, 6))).toEqual([0.1, 0.2, 0.3]);
		expect(mix.right).toBeNull();
	});

	it('deinterleaves stereo frames', () => {
		const mix = downmixInterleaved(new Float32Array([0.1, -0.1, 0.2, -0.2]), 2, 2);
		expect([...mix.left]).toEqual([expect.closeTo(0.1), expect.closeTo(0.2)]);
		expect([...mix.right!]).toEqual([expect.closeTo(-0.1), expect.closeTo(-0.2)]);
	});

	it('keeps centre-channel energy in 5.1, which the old path dropped', () => {
		// FL, FR, FC, LFE, BL, BR for one frame; only FC and LFE carry signal.
		const samples = new Float32Array([0, 0, 1, 1, 0, 0]);
		const mix = downmixInterleaved(samples, 1, 6);
		expect(close(mix.left![0], CENTRE_GAIN)).toBe(true);
		expect(close(mix.right![0], CENTRE_GAIN)).toBe(true);
	});

	it('honours the WebCodecs surround order FL, FR, FC, LFE, BL, BR', () => {
		const samples = new Float32Array([0, 0, 0, 0, 1, 0.5]);
		const mix = downmixInterleaved(samples, 1, 6);
		expect(close(mix.left![0], SURROUND_GAIN)).toBe(true);
		expect(close(mix.right![0], 0.5 * SURROUND_GAIN)).toBe(true);
	});

	it('ignores channels beyond 5.1 instead of throwing', () => {
		const samples = new Float32Array(8); // 8-channel frame
		samples[0] = 0.5;
		const mix = downmixInterleaved(samples, 1, 8);
		expect(mix.left![0]).toBeCloseTo(0.5);
	});
});
