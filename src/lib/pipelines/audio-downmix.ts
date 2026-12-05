import { OUTPUT } from '#lib/core/limits';

/** ITU-R BS.775 fold-down gains, rounded to three decimals as the spec fixes them. */
export const CENTRE_GAIN = 0.707;
export const SURROUND_GAIN = 0.5;

/** lamejs resamples internally but only down to this floor and up to 48 kHz. */
const MIN_ENCODER_RATE = 8_000;
const MAX_ENCODER_RATE = 48_000;

export const BITRATE_CHOICES = [64, 96, 128, 192, 320] as const;

export interface StereoMix {
	left: Float32Array;
	/** Null for a mono source: duplicating the channel would only double the file. */
	right: Float32Array | null;
}

/**
 * lamejs picks one of the MPEG sample rates itself, but the rate it is handed
 * has to be one it can represent, and the decoder that produced the PCM has to
 * agree with it — otherwise the track plays at the wrong speed.
 */
export function clampSampleRate(rate: number): number {
	if (!Number.isFinite(rate) || rate <= 0) return MAX_ENCODER_RATE;
	return Math.min(MAX_ENCODER_RATE, Math.max(MIN_ENCODER_RATE, Math.round(rate)));
}

/** Option values arrive as strings from the DOM; anything unrecognised keeps the default. */
export function parseBitrateKbps(value: string | undefined): number {
	const parsed = Number.parseInt(value ?? '', 10);
	return (BITRATE_CHOICES as readonly number[]).includes(parsed) ? parsed : OUTPUT.mp3BitrateKbps;
}

function clampSample(value: number): number {
	return value > 1 ? 1 : value < -1 ? -1 : value;
}

/**
 * L' = L + C·0.707 + Ls·0.5, R' = R + C·0.707 + Rs·0.5. The LFE is dropped: it
 * carries no directional information, so folding it in only adds rumble.
 */
export function downmixPlanar(channels: Float32Array[], length: number): StereoMix {
	if (channels.length <= 1) return { left: channels[0], right: null };
	if (channels.length === 2) return { left: channels[0], right: channels[1] };

	const planes = channels.slice(0, 6);
	const centre = planes[2];
	const leftSurround = planes[4];
	const rightSurround = planes[5];
	const left = new Float32Array(length);
	const right = new Float32Array(length);
	for (let index = 0; index < length; index += 1) {
		const middle = centre ? centre[index] * CENTRE_GAIN : 0;
		left[index] = clampSample(
			planes[0][index] + middle + (leftSurround ? leftSurround[index] * SURROUND_GAIN : 0)
		);
		right[index] = clampSample(
			planes[1][index] + middle + (rightSurround ? rightSurround[index] * SURROUND_GAIN : 0)
		);
	}
	return { left, right };
}

/**
 * Same rule for WebCodecs output, which arrives as one interleaved f32 plane.
 * WebCodecs orders surround channels FL, FR, FC, LFE, BL, BR.
 */
export function downmixInterleaved(
	samples: Float32Array,
	frames: number,
	channelCount: number
): StereoMix {
	const left = new Float32Array(frames);
	if (channelCount <= 1) {
		left.set(samples.subarray(0, frames));
		return { left, right: null };
	}

	const right = new Float32Array(frames);
	if (channelCount === 2) {
		for (let index = 0; index < frames; index += 1) {
			left[index] = samples[index * 2];
			right[index] = samples[index * 2 + 1];
		}
		return { left, right };
	}

	const planes = Math.min(channelCount, 6);
	for (let index = 0; index < frames; index += 1) {
		const base = index * channelCount;
		const middle = planes > 2 ? samples[base + 2] * CENTRE_GAIN : 0;
		const leftSurround = planes > 4 ? samples[base + 4] * SURROUND_GAIN : 0;
		const rightSurround = planes > 5 ? samples[base + 5] * SURROUND_GAIN : 0;
		left[index] = clampSample(samples[base] + middle + leftSurround);
		right[index] = clampSample(samples[base + 1] + middle + rightSurround);
	}
	return { left, right };
}
